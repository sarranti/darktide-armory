import React, { useMemo, useState } from "react";
import { useGoogleSheets } from "./useGoogleSheets";
import AboutPage from "./components/AboutPage";
import AppHeader from "./components/AppHeader";
import CatalogUpdateDialog from "./components/CatalogUpdateDialog";
import ClassTabs from "./components/ClassTabs";
import GroupedView from "./components/GroupedView";
import OptimalView from "./components/OptimalView";
import AllWeaponsView from "./components/AllWeaponsView";
import WeaponCard from "./components/WeaponCard";
import { isOptimalValue, toggleOptimalValue } from "./utils/optimalUtils";
import defaultClassMap, { parseClassMap } from "./utils/classMap";
import {
  catalogVersionsMatch,
  createCatalogUpdatePlan,
  createCatalogUpdateRequests,
} from "./utils/catalogSync";

const TEMPLATE_SPREADSHEET_ID = "1PesYeGrPRfMkwJP-Qwes2IR_vOaVpvtYUIR3VGi58tY";

const getExcelColumnName = (colIndex) => {
  let columnName = "";
  while (colIndex >= 0) {
    columnName = String.fromCharCode((colIndex % 26) + 65) + columnName;
    colIndex = Math.floor(colIndex / 26) - 1;
  }
  return columnName;
};

const getSheetProperties = (response, title) =>
  response.result.sheets?.find(
    ({ properties }) => properties.title.toLowerCase() === title.toLowerCase(),
  )?.properties;

const getOptionalSheetValues = async (spreadsheetId, range) => {
  try {
    return await window.gapi.client.sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
    });
  } catch {
    return null;
  }
};

export default function App() {
  const { isAuthenticated, login, tokenExpiry, silentRefresh } =
    useGoogleSheets();
  const [sheetId, setSheetId] = useState(
    localStorage.getItem("darktide_sheet_id") || "",
  );
  const [classMap, setClassMap] = useState(defaultClassMap);
  const [rawRows, setRawRows] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isApplyingCatalogUpdate, setIsApplyingCatalogUpdate] = useState(false);
  const [pendingCatalogUpdate, setPendingCatalogUpdate] = useState(null);
  const [catalogUpdateError, setCatalogUpdateError] = useState("");
  const [activeClass, setActiveClass] = useState("V");
  const [viewMode, setViewMode] = useState("about");
  const [selectedWeaponId, setSelectedWeaponId] = useState(null);

  const handleSheetInput = (inputValue) => {
    const sheetIdMatch = inputValue.match(/\/d\/([a-zA-Z0-9-_]+)/);
    setSheetId(sheetIdMatch ? sheetIdMatch[1] : inputValue.trim());
    setPendingCatalogUpdate(null);
    setCatalogUpdateError("");
  };

  const ensureAuth = async () => {
    if (!tokenExpiry || Date.now() > tokenExpiry) {
      try {
        console.log("Token expired. Refreshing silently...");
        await silentRefresh();
      } catch (err) {
        console.error("Silent refresh failed", err);
        alert("Session expired. Please click 'Authenticate' to log in again.");
        throw new Error("Auth required");
      }
    }
  };

  const fetchWeapons = async (checkCatalog = true) => {
    if (!sheetId) {
      alert("Please enter your Spreadsheet ID");
      return false;
    }
    await ensureAuth();
    if (checkCatalog) {
      setPendingCatalogUpdate(null);
      setCatalogUpdateError("");
    }

    setIsLoading(true);
    try {
      localStorage.setItem("darktide_sheet_id", sheetId);
      const [statsResponse, dataResponse] = await Promise.all([
        window.gapi.client.sheets.spreadsheets.values.get({
          spreadsheetId: sheetId,
          range: "Stats!A:ZZ",
        }),
        getOptionalSheetValues(sheetId, "Data!A:C"),
      ]);
      const statsRows = statsResponse.result.values || [];
      const dataRows = dataResponse?.result?.values || [];
      const nextClassMap = parseClassMap(dataRows) || defaultClassMap;
      setRawRows(statsRows);
      setClassMap(nextClassMap);
      setActiveClass((currentClass) =>
        Object.hasOwn(nextClassMap, currentClass)
          ? currentClass
          : Object.keys(nextClassMap)[0] || "",
      );

      if (checkCatalog) {
        try {
          const templateDataResponse =
            await window.gapi.client.sheets.spreadsheets.values.get({
              spreadsheetId: TEMPLATE_SPREADSHEET_ID,
              range: "Data!A:C",
            });
          const templateDataRows = templateDataResponse.result.values || [];

          if (catalogVersionsMatch(dataRows, templateDataRows)) {
            setCatalogUpdateError("");
            setPendingCatalogUpdate(null);
          } else {
            const templateStatsResponse =
              await window.gapi.client.sheets.spreadsheets.values.get({
                spreadsheetId: TEMPLATE_SPREADSHEET_ID,
                range: "Stats!A:ZZ",
              });
            const plan = createCatalogUpdatePlan({
              currentStats: statsRows,
              templateStats: templateStatsResponse.result.values || [],
              currentData: dataRows,
              templateData: templateDataRows,
            });

            setCatalogUpdateError(plan.error || "");
            setPendingCatalogUpdate(
              plan.hasChanges ? { plan, targetSheetId: sheetId } : null,
            );
          }
        } catch (error) {
          console.error("Catalog update check failed:", error);
          setCatalogUpdateError(
            "Your sheet loaded, but the template could not be checked for updates.",
          );
          setPendingCatalogUpdate(null);
        }
      }
      return true;
    } catch (err) {
      console.error(err);
      const message = err.result?.error?.message || err.message || "Unknown error";
      alert(`Failed to load sheet: ${message}`);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const applyCatalogUpdate = async () => {
    if (!pendingCatalogUpdate) return;
    if (pendingCatalogUpdate.targetSheetId !== sheetId) {
      setPendingCatalogUpdate(null);
      return;
    }

    setIsApplyingCatalogUpdate(true);
    try {
      await ensureAuth();
      const [
        currentStatsResponse,
        currentDataResponse,
        templateStatsResponse,
        templateDataResponse,
        templateGridResponse,
        targetMetadataResponse,
      ] = await Promise.all([
        window.gapi.client.sheets.spreadsheets.values.get({
          spreadsheetId: sheetId,
          range: "Stats!A:ZZ",
        }),
        getOptionalSheetValues(sheetId, "Data!A:C"),
        window.gapi.client.sheets.spreadsheets.values.get({
          spreadsheetId: TEMPLATE_SPREADSHEET_ID,
          range: "Stats!A:ZZ",
        }),
        window.gapi.client.sheets.spreadsheets.values.get({
          spreadsheetId: TEMPLATE_SPREADSHEET_ID,
          range: "Data!A:C",
        }),
        window.gapi.client.sheets.spreadsheets.get({
          spreadsheetId: TEMPLATE_SPREADSHEET_ID,
          includeGridData: true,
          ranges: ["Stats!A:ZZ", "Data!A:C"],
          fields:
            "sheets(properties(sheetId,title,gridProperties),data(rowData(values(userEnteredFormat,dataValidation)),rowMetadata(pixelSize),columnMetadata(pixelSize)))",
        }),
        window.gapi.client.sheets.spreadsheets.get({
          spreadsheetId: sheetId,
          fields: "sheets(properties(sheetId,title,gridProperties))",
        }),
      ]);

      const currentStats = currentStatsResponse.result.values || [];
      const currentData = currentDataResponse?.result?.values || [];
      const templateStats = templateStatsResponse.result.values || [];
      const templateData = templateDataResponse.result.values || [];
      const plan = createCatalogUpdatePlan({
        currentStats,
        templateStats,
        currentData,
        templateData,
      });
      if (plan.error) throw new Error(plan.error);

      const targetSheets = targetMetadataResponse.result.sheets || [];
      let targetDataSheet = getSheetProperties(targetMetadataResponse, "Data");
      if (!targetDataSheet) {
        const nextSheetId =
          Math.max(0, ...targetSheets.map(({ properties }) => properties.sheetId)) + 1;
        targetDataSheet = {
          sheetId: nextSheetId,
          isNew: true,
          gridProperties: {
            rowCount: Math.max(100, templateData.length),
            columnCount: Math.max(3, templateData[0]?.length || 0),
          },
        };
      }

      const requests = createCatalogUpdateRequests({
        plan,
        currentStats,
        templateStats,
        currentData,
        templateData,
        templateGrid: templateGridResponse,
        targetStatsSheet: getSheetProperties(targetMetadataResponse, "Stats"),
        targetDataSheet,
      });

      if (requests.length > 0) {
        await window.gapi.client.sheets.spreadsheets.batchUpdate({
          spreadsheetId: sheetId,
          resource: { requests },
        });
      }

      setPendingCatalogUpdate(null);
      setCatalogUpdateError("");
      await fetchWeapons(false);
    } catch (error) {
      console.error("Catalog update failed:", error);
      const message = error.result?.error?.message || error.message || "Unknown error";
      alert(`Could not update your sheet: ${message}`);
    } finally {
      setIsApplyingCatalogUpdate(false);
    }
  };

  const formattedWeapons = useMemo(() => {
    if (!rawRows || rawRows.length === 0) return [];
    const headers = rawRows[0];

    const collectedIdx = headers.findIndex((h) =>
      String(h || "").includes(`Collected_${activeClass}`),
    );
    const upgradedIdx = headers.findIndex((h) =>
      String(h || "").includes(`Upgraded_${activeClass}`),
    );
    const countIdx = headers.findIndex((h) =>
      String(h || "").includes(`Count_${activeClass}`),
    );

    return rawRows.slice(1).map((row, index) => {
      const isCollected = row[collectedIdx] === "TRUE";
      const isUpgraded = row[upgradedIdx] === "TRUE";
      let status = "None";
      if (isUpgraded) status = "U";
      else if (isCollected) status = "C";

      const optimalString = (row[2] || "").toString().toUpperCase();
      const rawType = (row[4] || "").toString().toUpperCase();
      let itemType = "Ranged";
      if (rawType === "TRUE" || rawType === "M") itemType = "Melee";
      else if (rawType === "C" || rawType === "CURIO") itemType = "Curio";

      const isOptimal = isOptimalValue(
        optimalString,
        activeClass,
        itemType,
        Object.keys(classMap),
      );

      return {
        rowIndex: index + 2,
        weaponName: row[0] || "Unknown",
        dumpStat: row[1] || "",
        availableClasses: row[3] || "",
        status,
        count: parseInt(row[countIdx], 10) || 0,
        isOptimal,
        rawOptimalString: optimalString,
        itemType,
        colCollectedLetter:
          collectedIdx !== -1 ? getExcelColumnName(collectedIdx) : null,
        colUpgradedLetter:
          upgradedIdx !== -1 ? getExcelColumnName(upgradedIdx) : null,
        colCountLetter: countIdx !== -1 ? getExcelColumnName(countIdx) : null,
      };
    });
  }, [rawRows, activeClass, classMap]);

  const displayedWeapons = useMemo(() => {
    return formattedWeapons.filter((weapon) =>
      weapon.availableClasses.includes(activeClass),
    );
  }, [formattedWeapons, activeClass]);

  const handleStatusCycle = async (weapon) => {
    if (!weapon.colCollectedLetter || !weapon.colUpgradedLetter) return;

    await ensureAuth();

    let nextCollected = "FALSE";
    let nextUpgraded = "FALSE";
    if (weapon.status === "None") nextCollected = "TRUE";
    else if (weapon.status === "C") {
      nextCollected = "TRUE";
      nextUpgraded = "TRUE";
    }

    try {
      await window.gapi.client.sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: sheetId,
        resource: {
          valueInputOption: "USER_ENTERED",
          data: [
            {
              range: `Stats!${weapon.colCollectedLetter}${weapon.rowIndex}`,
              values: [[nextCollected]],
            },
            {
              range: `Stats!${weapon.colUpgradedLetter}${weapon.rowIndex}`,
              values: [[nextUpgraded]],
            },
          ],
        },
      });
      fetchWeapons(false);
    } catch (err) {
      console.error("Status update failed:", err);
    }
  };

  const updateCountInSheet = async (weapon, value) => {
    if (!weapon.colCountLetter) return;

    await ensureAuth();

    const newCount = parseInt(value, 10) || 0;
    try {
      await window.gapi.client.sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `Stats!${weapon.colCountLetter}${weapon.rowIndex}`,
        valueInputOption: "USER_ENTERED",
        resource: { values: [[newCount]] },
      });
      setRawRows((prev) => {
        const updated = [...prev];
        const countIdx = prev[0].findIndex((h) =>
          String(h || "").includes(`Count_${activeClass}`),
        );
        if (updated[weapon.rowIndex - 1] && countIdx !== -1) {
          updated[weapon.rowIndex - 1][countIdx] = String(newCount);
        }
        return updated;
      });
    } catch (err) {
      console.error("Count sync failed:", err);
    }
  };

  const toggleOptimalStatus = async (weapon) => {
    let newValue = "";

    await ensureAuth();

    newValue = toggleOptimalValue(
      weapon.rawOptimalString,
      activeClass,
      weapon.itemType,
      Object.keys(classMap),
    );

    try {
      await window.gapi.client.sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `Stats!C${weapon.rowIndex}`,
        valueInputOption: "USER_ENTERED",
        resource: { values: [[newValue]] },
      });

      setRawRows((prev) => {
        const updated = [...prev];
        if (updated[weapon.rowIndex - 1]) {
          updated[weapon.rowIndex - 1][2] = newValue;
        }
        return updated;
      });
    } catch (err) {
      console.error("Optimal status toggle failed:", err);
    }
  };

  const handleLoadData = async () => {
    if (await fetchWeapons()) setViewMode("grouped");
  };

  return (
    <div className="dashboard">
      <AppHeader
        isAuthenticated={isAuthenticated}
        login={login}
        sheetId={sheetId}
        handleSheetInput={handleSheetInput}
        onLoadData={handleLoadData}
      />

      {catalogUpdateError && (
        <p className="catalog-update-error" role="status">
          {catalogUpdateError}
        </p>
      )}

      <nav className="main-nav">
        <button
          className={viewMode === "about" ? "active" : ""}
          onClick={() => setViewMode("about")}
        >
          About
        </button>
        {isAuthenticated && (
          <>
            <button
              className={viewMode === "grouped" ? "active" : ""}
              onClick={() => setViewMode("grouped")}
            >
              By Weapon
            </button>
            <button
              className={viewMode === "optimal" ? "active" : ""}
              onClick={() => setViewMode("optimal")}
            >
              Optimal
            </button>
            <button
              className={viewMode === "list" ? "active" : ""}
              onClick={() => setViewMode("list")}
            >
              Show All
            </button>
          </>
        )}
      </nav>

      <main>
        {viewMode === "about" && <AboutPage />}

        {viewMode !== "about" && isAuthenticated && rawRows.length > 0 && (
          <div className="controls-bar">
            <ClassTabs
              classMap={classMap}
              activeClass={activeClass}
              onSelectClass={setActiveClass}
            />
          </div>
        )}

        {viewMode !== "about" && isAuthenticated && rawRows.length > 0 && (
          <div className="view-container">
            {viewMode === "list" && (
              <AllWeaponsView
                displayedWeapons={displayedWeapons}
                handleStatusCycle={handleStatusCycle}
                updateCountInSheet={updateCountInSheet}
                toggleOptimalStatus={toggleOptimalStatus}
                activeClass={activeClass}
              />
            )}
            {viewMode === "optimal" && (
              <OptimalView
                displayedWeapons={displayedWeapons}
                handleStatusCycle={handleStatusCycle}
                updateCountInSheet={updateCountInSheet}
                toggleOptimalStatus={toggleOptimalStatus}
                activeClass={activeClass}
              />
            )}
            {viewMode === "grouped" && (
              <GroupedView
                displayedWeapons={displayedWeapons}
                selectedWeaponId={selectedWeaponId}
                onSelectWeapon={setSelectedWeaponId}
                handleStatusCycle={handleStatusCycle}
                updateCountInSheet={updateCountInSheet}
                toggleOptimalStatus={toggleOptimalStatus}
                activeClass={activeClass}
              />
            )}
          </div>
        )}
      </main>

      {pendingCatalogUpdate && (
        <CatalogUpdateDialog
          plan={pendingCatalogUpdate.plan}
          isApplying={isApplyingCatalogUpdate}
          onApply={applyCatalogUpdate}
          onDismiss={() => setPendingCatalogUpdate(null)}
        />
      )}
    </div>
  );
}

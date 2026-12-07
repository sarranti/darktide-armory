const normalizeText = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

const normalizeHeader = (value) => normalizeText(value).replace(/[\s_-]/g, "");

export function getWeaponId(row) {
  const weaponName = normalizeText(row?.[0]);
  const dumpStat = normalizeText(row?.[1]);
  return weaponName && dumpStat ? `${weaponName}|${dumpStat}` : null;
}

function getHeaderIndex(headers, names) {
  return headers.findIndex((header) => names.includes(normalizeHeader(header)));
}

function getClassEntries(dataRows) {
  if (!Array.isArray(dataRows) || dataRows.length < 2) return [];

  const headers = dataRows[0];
  const keyIndex = getHeaderIndex(headers, ["key", "code"]);
  const nameIndex = getHeaderIndex(headers, ["class", "name"]);
  if (keyIndex === -1 || nameIndex === -1) return [];

  const entries = [];
  const seenKeys = new Set();
  dataRows.slice(1).forEach((row, index) => {
    const key = String(row[keyIndex] || "").trim().toUpperCase();
    const name = String(row[nameIndex] || "").trim();
    if (/^[A-Z]$/.test(key) && name && !seenKeys.has(key)) {
      entries.push({ key, name, sourceRowNumber: index + 2 });
      seenKeys.add(key);
    }
  });
  return entries;
}

function findDuplicateWeaponIds(rows) {
  const seen = new Set();
  const duplicates = new Set();
  rows.slice(1).forEach((row) => {
    const id = getWeaponId(row);
    if (!id) return;
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  });
  return [...duplicates];
}

function getVersion(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return "";
  const versionIndex = getHeaderIndex(rows[0], ["version"]);
  return versionIndex === -1 ? "" : String(rows[1]?.[versionIndex] || "").trim();
}

export function catalogVersionsMatch(currentData, templateData) {
  const currentVersion = getVersion(currentData);
  const templateVersion = getVersion(templateData);
  return Boolean(currentVersion && templateVersion && currentVersion === templateVersion);
}

export function createCatalogUpdatePlan({
  currentStats,
  templateStats,
  currentData,
  templateData,
}) {
  if (!Array.isArray(currentStats?.[0]) || !Array.isArray(templateStats?.[0])) {
    return { error: "Both sheets must contain a Stats header row." };
  }

  const currentDuplicates = findDuplicateWeaponIds(currentStats);
  const templateDuplicates = findDuplicateWeaponIds(templateStats);
  if (currentDuplicates.length || templateDuplicates.length) {
    return {
      error: "Duplicate weapon name and dump-stat pairs were found. No update was prepared.",
      duplicateIds: [...new Set([...currentDuplicates, ...templateDuplicates])],
    };
  }

  const currentHeaders = currentStats[0];
  const templateHeaders = templateStats[0];
  const currentHeaderIndexes = new Map(
    currentHeaders.map((header, index) => [normalizeHeader(header), index]),
  );
  const templateHeaderIndexes = new Map(
    templateHeaders.map((header, index) => [normalizeHeader(header), index]),
  );
  const currentWeaponIndex = getHeaderIndex(currentHeaders, ["weapon"]);
  const currentStatIndex = getHeaderIndex(currentHeaders, ["dumpstat"]);
  const currentAvailabilityIndex = getHeaderIndex(currentHeaders, ["availableclass"]);
  const templateWeaponIndex = getHeaderIndex(templateHeaders, ["weapon"]);
  const templateStatIndex = getHeaderIndex(templateHeaders, ["dumpstat"]);
  const templateAvailabilityIndex = getHeaderIndex(templateHeaders, ["availableclass"]);

  if (
    [
      currentWeaponIndex,
      currentStatIndex,
      currentAvailabilityIndex,
      templateWeaponIndex,
      templateStatIndex,
      templateAvailabilityIndex,
    ].includes(-1)
  ) {
    return {
      error: "The Stats sheet is missing a required Weapon, Dump Stat, or Available_Class column.",
    };
  }

  const currentWeapons = new Map();
  const currentNames = new Map();
  currentStats.slice(1).forEach((row, index) => {
    const id = getWeaponId([row[currentWeaponIndex], row[currentStatIndex]]);
    if (id) currentWeapons.set(id, { row, rowNumber: index + 2 });

    const name = normalizeText(row[currentWeaponIndex]);
    if (!name) return;
    if (!currentNames.has(name)) currentNames.set(name, []);
    currentNames.get(name).push(String(row[currentStatIndex] || "").trim());
  });

  const newWeapons = [];
  const possibleStatChanges = [];
  const availabilityUpdates = [];
  templateStats.slice(1).forEach((row, index) => {
    const id = getWeaponId([row[templateWeaponIndex], row[templateStatIndex]]);
    if (!id) return;

    const existing = currentWeapons.get(id);
    if (!existing) {
      const name = normalizeText(row[templateWeaponIndex]);
      if (currentNames.has(name)) {
        possibleStatChanges.push({
          weaponName: String(row[templateWeaponIndex] || "").trim(),
          templateDumpStat: String(row[templateStatIndex] || "").trim(),
          existingDumpStats: currentNames.get(name),
        });
      } else {
        newWeapons.push({
          id,
          sourceRowNumber: index + 2,
          weaponName: String(row[templateWeaponIndex] || "").trim(),
          dumpStat: String(row[templateStatIndex] || "").trim(),
        });
      }
      return;
    }

    const existingClasses = String(existing.row[currentAvailabilityIndex] || "")
      .toUpperCase()
      .match(/[A-Z]/g) || [];
    const templateClasses = String(row[templateAvailabilityIndex] || "")
      .toUpperCase()
      .match(/[A-Z]/g) || [];
    const mergedClasses = [...new Set([...existingClasses, ...templateClasses])].join("");
    if (mergedClasses !== existingClasses.join("")) {
      availabilityUpdates.push({
        rowNumber: existing.rowNumber,
        weaponName: String(row[templateWeaponIndex] || "").trim(),
        value: mergedClasses,
      });
    }
  });

  const templateClasses = getClassEntries(templateData);
  const needsDataSetup = !Array.isArray(currentData?.[0]);
  if (
    !needsDataSetup &&
    (getHeaderIndex(currentData[0], ["key", "code"]) === -1 ||
      getHeaderIndex(currentData[0], ["class", "name"]) === -1)
  ) {
    return {
      error: "The Data tab exists but is missing the expected Key and Class columns.",
    };
  }
  const currentClassKeys = new Set(getClassEntries(currentData).map(({ key }) => key));
  const newClasses = templateClasses.filter(({ key }) => !currentClassKeys.has(key));
  const missingClassColumns = [];
  templateHeaders.forEach((header, sourceColumnIndex) => {
    if (!/^(Collected|Upgraded|Count)_[A-Z]$/i.test(String(header || "").trim())) {
      return;
    }
    if (currentHeaderIndexes.has(normalizeHeader(header))) return;
    missingClassColumns.push({
      header,
      sourceColumnIndex,
      targetColumnIndex: currentHeaders.length + missingClassColumns.length,
    });
  });

  const newVersion = getVersion(templateData);
  const currentVersion = getVersion(currentData);
  const canApply =
    needsDataSetup ||
    newClasses.length > 0 ||
    missingClassColumns.length > 0 ||
    newWeapons.length > 0 ||
    availabilityUpdates.length > 0 ||
    currentVersion !== newVersion;

  return {
    error: null,
    currentHeaders,
    templateHeaders,
    currentHeaderIndexes,
    templateHeaderIndexes,
    newClasses,
    needsDataSetup,
    missingClassColumns,
    newWeapons,
    possibleStatChanges,
    availabilityUpdates,
    currentVersion,
    newVersion,
    canApply,
    hasChanges: canApply || possibleStatChanges.length > 0,
  };
}

function getSheetGrid(snapshot, title) {
  const sheet = snapshot?.result?.sheets?.find(
    ({ properties }) => properties?.title?.toLowerCase() === title.toLowerCase(),
  );
  return sheet?.data?.[0] || {};
}

function getGridCell(rowData, rowIndex, columnIndex) {
  return rowData[rowIndex]?.values?.[columnIndex] || {};
}

function makeDefaultStatusValue(header) {
  return /^Count_/i.test(String(header || ""))
    ? { numberValue: 0 }
    : { boolValue: false };
}

function makeCellData(header, value, templateCell, useStatusDefault = false) {
  const cellData = {};
  const userEnteredValue = useStatusDefault
    ? makeDefaultStatusValue(header)
    : value === undefined || value === null || value === ""
      ? null
      : typeof value === "boolean"
        ? { boolValue: value }
        : typeof value === "number"
          ? { numberValue: value }
          : { stringValue: String(value) };

  if (userEnteredValue) cellData.userEnteredValue = userEnteredValue;
  if (templateCell.userEnteredFormat) {
    cellData.userEnteredFormat = templateCell.userEnteredFormat;
  }
  if (templateCell.dataValidation) {
    cellData.dataValidation = templateCell.dataValidation;
  }
  return cellData;
}

function findTemplateStyleColumn(header, templateHeaderIndexes, templateHeaders) {
  const normalizedHeader = normalizeHeader(header);
  if (templateHeaderIndexes.has(normalizedHeader)) {
    return templateHeaderIndexes.get(normalizedHeader);
  }

  const statusPrefix = String(header || "").match(/^(Collected|Upgraded|Count)_/i)?.[1];
  if (!statusPrefix) return -1;

  return templateHeaders.findIndex((candidate) =>
    String(candidate || "").toLowerCase().startsWith(`${statusPrefix.toLowerCase()}_`),
  );
}

function createStyledRows({
  headers,
  sourceValues,
  sourceRowNumber,
  sourceHeaderIndexes,
  sourceHeaders,
  sourceGridRows,
}) {
  const sourceRowIndex = sourceRowNumber - 1;
  return headers.map((header) => {
    const normalizedHeader = normalizeHeader(header);
    const sourceColumnIndex = findTemplateStyleColumn(
      header,
      sourceHeaderIndexes,
      sourceHeaders,
    );
    const sourceValueIndex = sourceHeaderIndexes.get(normalizedHeader);
    const isStatusColumn = /^(collected|upgraded|count)_/i.test(String(header || ""));
    const sourceCell =
      sourceColumnIndex === -1
        ? {}
        : getGridCell(sourceGridRows, sourceRowIndex, sourceColumnIndex);

    return makeCellData(
      header,
      sourceValueIndex === undefined ? undefined : sourceValues[sourceValueIndex],
      sourceCell,
      isStatusColumn,
    );
  });
}

export function createCatalogUpdateRequests({
  plan,
  currentStats,
  templateStats,
  currentData,
  templateData,
  templateGrid,
  targetStatsSheet,
  targetDataSheet,
}) {
  if (plan.error) throw new Error(plan.error);
  if (!targetStatsSheet || !targetDataSheet) {
    throw new Error("The target spreadsheet must contain a Stats tab.");
  }

  const statsGrid = getSheetGrid(templateGrid, "Stats");
  const dataGrid = getSheetGrid(templateGrid, "Data");
  const statsGridRows = statsGrid.rowData || [];
  const dataGridRows = dataGrid.rowData || [];
  const targetHeaders = [
    ...currentStats[0],
    ...plan.missingClassColumns.map(({ header }) => header),
  ];
  const requests = [];
  const requiredColumnCount = targetHeaders.length;
  const requiredStatsRowCount = currentStats.length + plan.newWeapons.length;
  const requiredDataRowCount = plan.needsDataSetup
    ? templateData.length
    : currentData.length + plan.newClasses.length;

  if (targetDataSheet.isNew) {
    requests.push({
      addSheet: {
        properties: {
          sheetId: targetDataSheet.sheetId,
          title: "Data",
          gridProperties: targetDataSheet.gridProperties,
        },
      },
    });
  }

  if (requiredColumnCount > targetStatsSheet.gridProperties.columnCount) {
    requests.push({
      appendDimension: {
        sheetId: targetStatsSheet.sheetId,
        dimension: "COLUMNS",
        length: requiredColumnCount - targetStatsSheet.gridProperties.columnCount,
      },
    });
  }
  if (requiredStatsRowCount > targetStatsSheet.gridProperties.rowCount) {
    requests.push({
      appendDimension: {
        sheetId: targetStatsSheet.sheetId,
        dimension: "ROWS",
        length: requiredStatsRowCount - targetStatsSheet.gridProperties.rowCount,
      },
    });
  }
  if (!targetDataSheet.isNew && requiredDataRowCount > targetDataSheet.gridProperties.rowCount) {
    requests.push({
      appendDimension: {
        sheetId: targetDataSheet.sheetId,
        dimension: "ROWS",
        length: requiredDataRowCount - targetDataSheet.gridProperties.rowCount,
      },
    });
  }

  if (plan.missingClassColumns.length > 0) {
    const rows = Array.from({ length: currentStats.length }, (_, rowIndex) => ({
      values: plan.missingClassColumns.map(({ header, sourceColumnIndex }) => {
        const sourceCell = getGridCell(
          statsGridRows,
          rowIndex === 0 ? 0 : 1,
          sourceColumnIndex,
        );
        return makeCellData(
          header,
          rowIndex === 0 ? header : undefined,
          sourceCell,
          rowIndex > 0,
        );
      }),
    }));
    requests.push({
      updateCells: {
        start: {
          sheetId: targetStatsSheet.sheetId,
          startRowIndex: 0,
          startColumnIndex: currentStats[0].length,
        },
        rows,
        fields: "userEnteredValue,userEnteredFormat,dataValidation",
      },
    });
    plan.missingClassColumns.forEach(({ sourceColumnIndex, targetColumnIndex }) => {
      const pixelSize = statsGrid.columnMetadata?.[sourceColumnIndex]?.pixelSize;
      if (pixelSize) {
        requests.push({
          updateDimensionProperties: {
            range: {
              sheetId: targetStatsSheet.sheetId,
              dimension: "COLUMNS",
              startIndex: targetColumnIndex,
              endIndex: targetColumnIndex + 1,
            },
            properties: { pixelSize },
            fields: "pixelSize",
          },
        });
      }
    });
  }

  const availabilityColumnIndex = getHeaderIndex(currentStats[0], ["availableclass"]);
  plan.availabilityUpdates.forEach(({ rowNumber, value }) => {
    requests.push({
      updateCells: {
        start: {
          sheetId: targetStatsSheet.sheetId,
          startRowIndex: rowNumber - 1,
          startColumnIndex: availabilityColumnIndex,
        },
        rows: [{ values: [{ userEnteredValue: { stringValue: value } }] }],
        fields: "userEnteredValue",
      },
    });
  });

  if (plan.newWeapons.length > 0) {
    const rows = plan.newWeapons.map(({ sourceRowNumber }) => ({
      values: createStyledRows({
        headers: targetHeaders,
        sourceValues: templateStats[sourceRowNumber - 1] || [],
        sourceRowNumber,
        sourceHeaderIndexes: plan.templateHeaderIndexes,
        sourceHeaders: plan.templateHeaders,
        sourceGridRows: statsGridRows,
      }),
    }));
    requests.push({
      updateCells: {
        start: {
          sheetId: targetStatsSheet.sheetId,
          startRowIndex: currentStats.length,
          startColumnIndex: 0,
        },
        rows,
        fields: "userEnteredValue,userEnteredFormat,dataValidation",
      },
    });
    plan.newWeapons.forEach(({ sourceRowNumber }, index) => {
      const pixelSize = statsGrid.rowMetadata?.[sourceRowNumber - 1]?.pixelSize;
      if (pixelSize) {
        const targetRowIndex = currentStats.length + index;
        requests.push({
          updateDimensionProperties: {
            range: {
              sheetId: targetStatsSheet.sheetId,
              dimension: "ROWS",
              startIndex: targetRowIndex,
              endIndex: targetRowIndex + 1,
            },
            properties: { pixelSize },
            fields: "pixelSize",
          },
        });
      }
    });
  }

  if (plan.needsDataSetup) {
    const dataRows = templateData.map((row, rowIndex) => ({
      values: row.map((value, columnIndex) =>
        makeCellData(
          templateData[0][columnIndex],
          value,
          getGridCell(dataGridRows, rowIndex, columnIndex),
        ),
      ),
    }));
    requests.push({
      updateCells: {
        start: {
          sheetId: targetDataSheet.sheetId,
          startRowIndex: 0,
          startColumnIndex: 0,
        },
        rows: dataRows,
        fields: "userEnteredValue,userEnteredFormat,dataValidation",
      },
    });
    (dataGrid.columnMetadata || []).forEach(({ pixelSize }, columnIndex) => {
      if (!pixelSize) return;
      requests.push({
        updateDimensionProperties: {
          range: {
            sheetId: targetDataSheet.sheetId,
            dimension: "COLUMNS",
            startIndex: columnIndex,
            endIndex: columnIndex + 1,
          },
          properties: { pixelSize },
          fields: "pixelSize",
        },
      });
    });
  } else if (plan.newClasses.length > 0) {
    const templateDataHeaderIndexes = new Map(
      templateData[0].map((header, index) => [normalizeHeader(header), index]),
    );
    const rows = plan.newClasses.map(({ sourceRowNumber }) => {
      const sourceValues = templateData[sourceRowNumber - 1] || [];
      return {
        values: currentData[0].map((header) => {
          const normalizedHeader = normalizeHeader(header);
          const sourceColumnIndex = templateDataHeaderIndexes.get(normalizedHeader);
          const sourceCell =
            sourceColumnIndex === undefined
              ? {}
              : getGridCell(dataGridRows, sourceRowNumber - 1, sourceColumnIndex);
          const value =
            sourceColumnIndex === undefined ? undefined : sourceValues[sourceColumnIndex];
          return makeCellData(header, value, sourceCell);
        }),
      };
    });
    requests.push({
      updateCells: {
        start: {
          sheetId: targetDataSheet.sheetId,
          startRowIndex: currentData.length,
          startColumnIndex: 0,
        },
        rows,
        fields: "userEnteredValue,userEnteredFormat,dataValidation",
      },
    });
  }

  if (!plan.needsDataSetup && plan.newVersion && plan.currentVersion !== plan.newVersion) {
    const versionColumnIndex = getHeaderIndex(currentData[0], ["version"]);
    if (versionColumnIndex !== -1) {
      requests.push({
        updateCells: {
          start: {
            sheetId: targetDataSheet.sheetId,
            startRowIndex: 1,
            startColumnIndex: versionColumnIndex,
          },
          rows: [{ values: [{ userEnteredValue: { stringValue: plan.newVersion } }] }],
          fields: "userEnteredValue",
        },
      });
    }
  }

  return requests;
}

import assert from "node:assert/strict";
import test from "node:test";
import {
  catalogVersionsMatch,
  createCatalogUpdatePlan,
  createCatalogUpdateRequests,
  getWeaponId,
} from "../src/utils/catalogSync.js";

const currentStats = [
  [
    "Weapon",
    "Dump Stat",
    "Optimal",
    "Available_Class",
    "Melee",
    "Collected_V",
    "Upgraded_V",
    "Count_V",
  ],
  ["Lasgun", "Mobility", "FALSE", "V", "FALSE", "TRUE", "FALSE", 4],
];

const templateStats = [
  [
    "Weapon",
    "Dump Stat",
    "Optimal",
    "Available_Class",
    "Melee",
    "Collected_V",
    "Upgraded_V",
    "Count_V",
    "Collected_S",
    "Upgraded_S",
    "Count_S",
  ],
  ["Lasgun", "Mobility", "TRUE", "VS", "FALSE", "FALSE", "FALSE", 0, "FALSE", "FALSE", 0],
  ["Laspistol", "Mobility", "TRUE", "VS", "FALSE", "FALSE", "FALSE", 0, "FALSE", "FALSE", 0],
];

const currentData = [
  ["Key", "Class", "Version"],
  ["V", "Veteran", "1.0"],
];

const templateData = [
  ["Key", "Class", "Version"],
  ["V", "Veteran", "1.1"],
  ["S", "Skitarii", ""],
];

const createGridCell = (value) => ({
  userEnteredValue: { stringValue: String(value) },
  userEnteredFormat: { backgroundColor: { red: 0.2 } },
  dataValidation: { condition: { type: "BOOLEAN" } },
});

const templateGrid = {
  result: {
    sheets: [
      {
        properties: { title: "Stats" },
        data: [
          {
            rowData: Array.from({ length: 3 }, (_, row) => ({
              values: Array.from({ length: 11 }, (_, column) =>
                createGridCell(`${row}:${column}`),
              ),
            })),
          },
        ],
      },
      {
        properties: { title: "Data" },
        data: [
          {
            rowData: Array.from({ length: 3 }, (_, row) => ({
              values: Array.from({ length: 3 }, (_, column) =>
                createGridCell(`${row}:${column}`),
              ),
            })),
          },
        ],
      },
    ],
  },
};

test("A+B keys normalize whitespace and case", () => {
  assert.equal(getWeaponId([" Lasgun ", "  Mobility  "]), "lasgun|mobility");
});

test("matching non-empty versions allow the catalog fetch to be skipped", () => {
  assert.equal(
    catalogVersionsMatch(
      [["Key", "Class", "Version"], ["V", "Veteran", "2026.12.07"]],
      [["Key", "Class", "Version"], ["V", "Veteran", "2026.12.07"]],
    ),
    true,
  );
  assert.equal(
    catalogVersionsMatch(
      [["Key", "Class", "Version"], ["V", "Veteran", "2026.12.06"]],
      [["Key", "Class", "Version"], ["V", "Veteran", "2026.12.07"]],
    ),
    false,
  );
  assert.equal(
    catalogVersionsMatch(
      [["Key", "Class", "Version"], ["V", "Veteran", ""]],
      [["Key", "Class", "Version"], ["V", "Veteran", ""]],
    ),
    false,
  );
});

test("catalog plans add classes/weapons and preserve existing settings", () => {
  const plan = createCatalogUpdatePlan({
    currentStats,
    templateStats,
    currentData,
    templateData,
  });

  assert.equal(plan.newClasses.length, 1);
  assert.equal(plan.missingClassColumns.length, 3);
  assert.equal(plan.newWeapons.length, 1);
  assert.deepEqual(plan.availabilityUpdates, [
    { rowNumber: 2, weaponName: "Lasgun", value: "VS" },
  ]);

  const requests = createCatalogUpdateRequests({
    plan,
    currentStats,
    templateStats,
    currentData,
    templateData,
    templateGrid,
    targetStatsSheet: {
      sheetId: 10,
      gridProperties: { rowCount: 100, columnCount: 8 },
    },
    targetDataSheet: {
      sheetId: 11,
      gridProperties: { rowCount: 100, columnCount: 3 },
    },
  });
  const newWeaponRequest = requests.find(
    (request) => request.updateCells?.start.rowIndex === currentStats.length,
  );
  const newWeaponCells = newWeaponRequest.updateCells.rows[0].values;

  assert.equal(newWeaponCells[2].userEnteredValue.stringValue, "TRUE");
  assert.equal(newWeaponCells[5].userEnteredValue.boolValue, false);
  assert.equal(newWeaponCells[7].userEnteredValue.numberValue, 0);
  assert.ok(newWeaponCells[0].userEnteredFormat);
  assert.ok(newWeaponCells[5].dataValidation);

  const existingStatusUpdate = requests.find(
    (request) => request.updateCells?.start.rowIndex === 1,
  );
  assert.equal(existingStatusUpdate.updateCells.start.columnIndex, 3);
  assert.equal(existingStatusUpdate.updateCells.fields, "userEnteredValue");
  for (const request of requests) {
    if (request.updateCells) {
      assert.ok(Number.isInteger(request.updateCells.start.rowIndex));
      assert.ok(Number.isInteger(request.updateCells.start.columnIndex));
      assert.equal("startRowIndex" in request.updateCells.start, false);
      assert.equal("startColumnIndex" in request.updateCells.start, false);
    }
  }
});

test("duplicate A+B keys block the entire update", () => {
  const plan = createCatalogUpdatePlan({
    currentStats: [...currentStats, ["Lasgun", " mobility ", "", "", ""]],
    templateStats,
    currentData,
    templateData,
  });

  assert.match(plan.error, /Duplicate weapon name and dump-stat pairs/);
});

test("missing Data tab is created and seeded from the template", () => {
  const plan = createCatalogUpdatePlan({
    currentStats,
    templateStats,
    currentData: [],
    templateData,
  });
  const requests = createCatalogUpdateRequests({
    plan,
    currentStats,
    templateStats,
    currentData: [],
    templateData,
    templateGrid,
    targetStatsSheet: {
      sheetId: 10,
      gridProperties: { rowCount: 100, columnCount: 8 },
    },
    targetDataSheet: {
      sheetId: 12,
      isNew: true,
      gridProperties: { rowCount: 100, columnCount: 3 },
    },
  });

  assert.equal(plan.needsDataSetup, true);
  assert.equal(requests[0].addSheet.properties.title, "Data");
  assert.equal(requests[0].addSheet.properties.sheetId, 12);

  const dataRequest = requests.find(
    (request) => request.updateCells?.start.sheetId === 12,
  );
  assert.equal(dataRequest.updateCells.start.rowIndex, 0);
  assert.equal(dataRequest.updateCells.rows[0].values[0].userEnteredValue.stringValue, "Key");
  assert.equal(dataRequest.updateCells.rows[1].values[0].userEnteredValue.stringValue, "V");
  assert.equal(dataRequest.updateCells.rows[1].values[2].userEnteredValue.stringValue, "1.1");
  assert.ok(dataRequest.updateCells.rows[1].values[0].userEnteredFormat);
});

test("unrecognized non-empty Data tabs block updates", () => {
  const plan = createCatalogUpdatePlan({
    currentStats,
    templateStats,
    currentData: [["Notes", "Owner"], ["personal", "user"]],
    templateData,
  });

  assert.match(plan.error, /missing the expected Key and Class columns/);
});

test("Key/Name Data tabs repair blank class rows and add Version without duplicating keys", () => {
  const personalData = [
    ["Key", "Name"],
    ["V", "Veteran"],
    ["N", ""],
    ["N", ""],
  ];
  const currentStatsWithNoChanges = [
    templateStats[0],
    templateStats[1],
    templateStats[2],
  ];
  const templateDataWithNewClass = [
    ["Key", "Class", "Version"],
    ["V", "Veteran", "2026.12.07"],
    ["N", "Novitiate", ""],
  ];
  const plan = createCatalogUpdatePlan({
    currentStats: currentStatsWithNoChanges,
    templateStats: currentStatsWithNoChanges,
    currentData: personalData,
    templateData: templateDataWithNewClass,
  });

  assert.deepEqual(plan.newClasses, []);
  assert.deepEqual(plan.missingDataHeaders, ["Version"]);
  assert.deepEqual(plan.classNameUpdates, [
    { key: "N", name: "Novitiate", rowNumber: 3 },
    { key: "N", name: "Novitiate", rowNumber: 4 },
  ]);

  const requests = createCatalogUpdateRequests({
    plan,
    currentStats: currentStatsWithNoChanges,
    templateStats: currentStatsWithNoChanges,
    currentData: personalData,
    templateData: templateDataWithNewClass,
    templateGrid,
    targetStatsSheet: {
      sheetId: 10,
      gridProperties: { rowCount: 100, columnCount: 11 },
    },
    targetDataSheet: {
      sheetId: 11,
      gridProperties: { rowCount: 100, columnCount: 2 },
    },
  });
  const dataHeaderAndVersionRequest = requests.find(
    (request) => request.updateCells?.start.columnIndex === 2,
  );

  assert.equal(dataHeaderAndVersionRequest.updateCells.rows[0].values[0].userEnteredValue.stringValue, "Version");
  assert.equal(dataHeaderAndVersionRequest.updateCells.rows[1].values[0].userEnteredValue.stringValue, "2026.12.07");
  assert.equal(
    requests.filter((request) => request.updateCells?.start.columnIndex === 0 && request.updateCells.start.sheetId === 11).length,
    0,
  );
  assert.equal(
    requests.filter((request) => request.updateCells?.start.columnIndex === 1 && [2, 3].includes(request.updateCells.start.rowIndex)).length,
    2,
  );
});

const classMap = {
  V: "Veteran",
  Z: "Zealot",
  P: "Psyker",
  O: "Ogryn",
  A: "Arbites",
  H: "Scum",
  S: "Skitarii",
  N: "Novitiate"
};

export function parseClassMap(rows) {
  if (!Array.isArray(rows) || rows.length < 2 || !Array.isArray(rows[0])) return null;

  const headers = rows[0].map((header) =>
    String(header || "").trim().toLowerCase(),
  );
  const codeIndex = headers.findIndex((header) => ["code", "key"].includes(header));
  const nameIndex = headers.findIndex((header) => ["name", "class"].includes(header));
  if (codeIndex === -1 || nameIndex === -1) return null;

  const parsedClassMap = {};
  rows.slice(1).forEach((row) => {
    const code = String(row[codeIndex] || "").trim().toUpperCase();
    const name = String(row[nameIndex] || "").trim();
    if (/^[A-Z]$/.test(code) && name && !Object.hasOwn(parsedClassMap, code)) {
      parsedClassMap[code] = name;
    }
  });

  return Object.keys(parsedClassMap).length > 0 ? parsedClassMap : null;
}

export default classMap;

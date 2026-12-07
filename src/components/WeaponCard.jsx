import React from "react";

export default function WeaponCard({
  weapon,
  onToggleOptimal,
  onCycleStatus,
  onCountChange,
  activeClass,
}) {
  const isSainted = weapon.status === "U" && weapon.isOptimal;

  return (
    <div
      key={weapon.rowIndex}
      className={`weapon-card status-${weapon.status} ${isSainted ? "optimal-border" : ""}`}
    >
      <button
        className={`optimal-star ${weapon.isOptimal ? "filled" : ""}`}
        onClick={() => onToggleOptimal(weapon)}
      >
        ★
      </button>

      <h3>{weapon.weaponName}</h3>
      <span className="dump-stat">Dump: {weapon.dumpStat}</span>

      <div className="card-controls">
        <button
          className={`status-btn ${weapon.status}`}
          onClick={() => onCycleStatus(weapon)}
        >
          {weapon.status === "None" && "☐ Unowned"}
          {weapon.status === "C" && "☑ Collected"}
          {weapon.status === "U" && "🔥 Upgraded"}
        </button>
        <div className="count-picker">
          <button
            type="button"
            className="count-step-btn"
            onClick={() => onCountChange(weapon, Math.max(0, Number(weapon.count || 0) - 1))}
            aria-label={`Decrease quantity for ${weapon.weaponName}`}
          >
            −
          </button>
          <input
            type="number"
            min="0"
            value={weapon.count}
            onChange={(e) => onCountChange(weapon, e.target.value)}
          />
          <button
            type="button"
            className="count-step-btn"
            onClick={() => onCountChange(weapon, Number(weapon.count || 0) + 1)}
            aria-label={`Increase quantity for ${weapon.weaponName}`}
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}

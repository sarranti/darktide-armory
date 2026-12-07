import React from "react";
import "./CatalogUpdateDialog.css";

export default function CatalogUpdateDialog({
  plan,
  isApplying,
  onApply,
  onDismiss,
}) {
  const weaponPreview = plan.newWeapons.slice(0, 6);
  const canDismiss = !isApplying;

  return (
    <div
      className="catalog-update-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && canDismiss) onDismiss();
      }}
    >
      <section
        className="catalog-update-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="catalog-update-title"
        aria-describedby="catalog-update-summary"
      >
        <div className="catalog-update-heading">
          <div>
            <p className="catalog-update-eyebrow">CATALOG UPDATE</p>
            <h2 id="catalog-update-title">New template changes</h2>
          </div>
          <button
            type="button"
            className="catalog-update-close"
            onClick={onDismiss}
            disabled={!canDismiss}
            aria-label="Dismiss catalog update"
          >
            ×
          </button>
        </div>

        <div id="catalog-update-summary" className="catalog-update-summary">
          {plan.needsDataSetup && (
            <p>
              Your sheet is missing the <code>Data</code> tab. It will be created
              with the template class list and current version.
            </p>
          )}
          {!plan.needsDataSetup && plan.missingDataHeaders.length > 0 && (
            <p>
              Missing Data columns will be added: {plan.missingDataHeaders.join(", ")}.
            </p>
          )}
          {plan.classNameUpdates.length > 0 && (
            <p>
              <strong>{plan.classNameUpdates.length}</strong> existing class
              {plan.classNameUpdates.length === 1 ? " row will" : " rows will"} have
              missing names filled in without adding duplicate keys.
            </p>
          )}
          {plan.newClasses.length > 0 && (
            <p>
              <strong>{plan.newClasses.length}</strong>{" "}
              {plan.newClasses.length === 1 ? "class" : "classes"} added:{" "}
              {plan.newClasses.map(({ name }) => name).join(", ")}
            </p>
          )}
          {plan.missingClassColumns.length > 0 && (
            <p>
              <strong>{plan.missingClassColumns.length}</strong> class status/count
              columns will be added to your Stats sheet.
            </p>
          )}
          {plan.newWeapons.length > 0 && (
            <div>
              <p>
                <strong>{plan.newWeapons.length}</strong>{" "}
                {plan.newWeapons.length === 1 ? "weapon row" : "weapon rows"} will
                be added with the template formatting and optimal value.
              </p>
              <ul className="catalog-update-weapons">
                {weaponPreview.map(({ id, weaponName, dumpStat }) => (
                  <li key={id}>
                    {weaponName} <span>{dumpStat}</span>
                  </li>
                ))}
                {plan.newWeapons.length > weaponPreview.length && (
                  <li>and {plan.newWeapons.length - weaponPreview.length} more</li>
                )}
              </ul>
            </div>
          )}
          {plan.availabilityUpdates.length > 0 && (
            <p>
              <strong>{plan.availabilityUpdates.length}</strong> existing{" "}
              {plan.availabilityUpdates.length === 1 ? "weapon gains" : "weapons gain"}
              {" "}class access. Your optimal and collection settings will be kept.
            </p>
          )}
          {plan.currentVersion !== plan.newVersion && plan.newVersion && (
            <p>
              Template version: {plan.currentVersion || "unknown"} → {plan.newVersion}
            </p>
          )}
          {plan.possibleStatChanges.length > 0 && (
            <div className="catalog-update-review">
              <strong>Needs review</strong>
              <p>
                These names already exist with a different dump stat, so they will
                not be added automatically:
              </p>
              <ul className="catalog-update-weapons">
                {plan.possibleStatChanges.slice(0, 6).map((item) => (
                  <li key={`${item.weaponName}-${item.templateDumpStat}`}>
                    {item.weaponName} <span>{item.templateDumpStat}</span>
                  </li>
                ))}
                {plan.possibleStatChanges.length > 6 && (
                  <li>and {plan.possibleStatChanges.length - 6} more</li>
                )}
              </ul>
            </div>
          )}
          <p className="catalog-update-preserve">
            Existing collection counts, statuses, and optimal choices will not be
            overwritten.
          </p>
        </div>

        <div className="catalog-update-actions">
          <button
            type="button"
            className="catalog-update-later"
            onClick={onDismiss}
            disabled={!canDismiss}
          >
            Later
          </button>
          {plan.canApply && (
            <button
              type="button"
              onClick={onApply}
              disabled={isApplying}
            >
              {isApplying ? "Updating sheet..." : "Apply updates"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

/**
 * The "edit filters" dialog DOM, as Stash draws it, for the filter-dialog tests.
 *
 * The card bodies are portalled into `.criterion-editor` boxes, one per card
 * type present; the tag row and the footer's Apply button are the rest of the
 * shape the plugin reads.
 */
export function installDialogDom(types: string[] = ["language"]): void {
  document.body.innerHTML = `
    <div class="edit-filter-dialog">
      <div class="dialog-content">
        <div class="wrap-tags filter-tags"></div>
        <div class="criterion-list">
          ${types
            .map(
              (type) =>
                `<div data-type="${type}"><div class="filter-item-header"><span class="mr-auto">${type}</span></div><div class="criterion-editor"></div></div>`
            )
            .join("")}
        </div>
        <div class="modal-footer">
          <button class="btn btn-primary">Apply</button>
        </div>
      </div>
    </div>
  `;
}

/** The Save subdialog Stash mounts over the edit-filters dialog */
export function installSaveDialogDom(): void {
  document.body.innerHTML = `
    <div class="save-filter-dialog">
      <div class="modal-footer">
        <button class="btn btn-primary">Save</button>
      </div>
    </div>
  `;
}

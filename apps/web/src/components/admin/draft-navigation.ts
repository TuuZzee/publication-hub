let warningActive = false;

function warn(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

export function hasUnsavedDraft() {
  return warningActive;
}

export function allowDraftNavigation() {
  warningActive = false;
  window.removeEventListener("beforeunload", warn);
}

export function guardUnsavedDraft() {
  warningActive = true;
  window.addEventListener("beforeunload", warn);
  return allowDraftNavigation;
}

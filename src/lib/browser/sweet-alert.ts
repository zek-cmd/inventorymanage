/**
 * SweetAlert2 comes from the npm package, not a bundled copy, so its dialogs
 * share the app's build and its types. heightAuto is turned off once
 * here, the way the old vendor file was set up, so popups do not stretch the
 * page when the dashboard scrolls behind them.
 */
import Swal from "sweetalert2";

export type { SweetAlertIcon, SweetAlertResult } from "sweetalert2";

/** The dialogs the dashboard uses, with the app's own defaults applied. */
export const swal = Swal.mixin({
  heightAuto: false,
});

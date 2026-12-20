import { queryOptions } from "@tanstack/react-query";

import type { Role } from "#/lib/access.ts";
import { liveKey } from "#/lib/live-updates.ts";
import type { LiveViewer } from "#/lib/live-updates.ts";
import { getPatientAppointments } from "#/server/appointments.functions.ts";
import { getCoverages } from "#/server/coverages.functions.ts";
import { getGuardians } from "#/server/guardians.functions.ts";
import { getInsurers } from "#/server/insurers.functions.ts";
import { getPatientEditors } from "#/server/patient-editors.functions.ts";
import { getPatientChanges, getPatientDetails } from "#/server/patients.functions.ts";

// A patient's page as a live query (docs/adr/0016-live-updates-by-signal.md):
// read again on a signal on `patientPage`, since who edits the patient decides
// whether the viewer sees them in full, and on each visit and save.

/** Everything the patient's page shows, read together. */
async function readPatientPage(patientId: string, admin: boolean) {
  const data = { patientId };
  const [details, coverages, guardians, editors, history, appointments, insurers] =
    await Promise.all([
      getPatientDetails({ data }),
      getCoverages({ data }),
      getGuardians({ data }),
      getPatientEditors({ data }),
      admin ? getPatientChanges({ data }) : null,
      getPatientAppointments({ data }),
      getInsurers({ data: { includeInactive: false } }),
    ]);
  // When it was read, which says how far the next appointment is.
  const readAt = new Date();
  return { details, coverages, guardians, editors, history, appointments, insurers, readAt };
}

export function patientPageQuery(
  viewer: LiveViewer & { roles: readonly Role[] },
  patientId: string,
) {
  return queryOptions({
    queryKey: liveKey("patientPage", viewer, patientId),
    queryFn: () => readPatientPage(patientId, viewer.roles.includes("admin")),
    staleTime: Infinity,
  });
}

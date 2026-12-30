import { appointmentRefusals } from "#/routes/_app/agenda/-booking-request.ts";

/** What changing an appointment's status says when it is refused. */
export const statusRefusals = {
  ...appointmentRefusals,
  forbidden: { text: "Tu rol no permite ese cambio en este turno." },
  notFound: { text: "No encontramos ese turno." },
  notAllowed: { text: "El turno ya cambió de estado. Volvé a abrirlo." },
  beforeStart: { text: "Un turno se marca ausente recién después de su hora." },
  nothingToUndo: { text: "No hay un cambio para deshacer." },
  tooLate: { text: "Un cambio de estado solo se deshace el mismo día." },
  timeTaken: { text: "Ese horario ya se ocupó con otro turno: no se puede volver atrás." },
  roomFull: { text: "El consultorio ya no tiene lugar a esa hora: no se puede volver atrás." },
  roomInactive: { text: "El consultorio del turno está archivado: no se puede volver atrás." },
};

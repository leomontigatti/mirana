import { createContext, useContext } from "react";

/** Whether the `Field` around a control needs an answer, which its control tells a screen reader. */
export const FieldRequiredContext = createContext(false);

export const useFieldRequired = () => useContext(FieldRequiredContext);

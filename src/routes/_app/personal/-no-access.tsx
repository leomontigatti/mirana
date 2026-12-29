import { Link } from "@tanstack/react-router";
import { UserCogIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { ListPage } from "#/components/ui/record-page.tsx";

/** The staff's screens for whoever is no admin, who gets here only by an address. */
export const NoStaffAccess = () => (
  <ListPage title="Personal">
    <EmptyState
      icon={UserCogIcon}
      title="No tenés acceso al personal"
      description="Solo un administrador puede verlo y cambiarlo."
    >
      <Button render={<Link to="/" activeOptions={{ exact: true }} />}>Ir al inicio</Button>
    </EmptyState>
  </ListPage>
);

import { Link, useRouter } from "@tanstack/react-router";
import type { LinkProps } from "@tanstack/react-router";
import { SearchXIcon, TriangleAlertIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { NavigationProgress, useIsInFrame } from "#/components/ui/sidebar.tsx";
import { TopBar } from "#/components/ui/top-bar.tsx";

/** A page with only something to say, in the app's frame or, with none, over the whole window. */
const Notice = (props: {
  /** The section it is in; with none, its own title is the page's heading. */
  section?: string;
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
}) => {
  const isInFrame = useIsInFrame();
  const notice = (
    <div className="flex flex-1 p-4">
      <EmptyState
        isPage={props.section === undefined}
        icon={props.icon}
        title={props.title}
        description={props.description}
      >
        {props.children}
      </EmptyState>
    </div>
  );
  return isInFrame ? (
    <>
      <TopBar title={props.section} />
      {notice}
    </>
  ) : (
    <main className="flex min-h-svh flex-col">
      <NavigationProgress />
      {notice}
    </main>
  );
};

export const MissingPage = () => (
  <Notice
    icon={SearchXIcon}
    title="No encontramos esta página"
    description="Puede que el enlace esté mal o que ya no exista."
  >
    <Button render={<Link to="/" activeOptions={{ exact: true }} />}>Ir al inicio</Button>
  </Notice>
);

/** A record that is not there: `title` says which, such as `No encontramos este cliente`. */
export const MissingRecord = (props: {
  title: string;
  list: { label: string; to: LinkProps["to"] };
}) => (
  <Notice
    section={props.list.label}
    icon={SearchXIcon}
    title={props.title}
    description="Puede que el enlace esté mal o que ya no exista."
  >
    <Button render={<Link to={props.list.to} activeOptions={{ exact: true }} />}>
      Volver a {props.list.label}
    </Button>
  </Notice>
);

/**
 * A page whose loading failed, for the router's `defaultErrorComponent`. With no menu around it, it
 * offers the way home too.
 */
export const FailedPage = () => {
  const router = useRouter();
  const isInFrame = useIsInFrame();
  return (
    <Notice
      icon={TriangleAlertIcon}
      title="No pudimos cargar esta página"
      description="Fijate que tengas internet y probá de nuevo."
    >
      <Button onClick={() => router.invalidate()}>Probar de nuevo</Button>
      {!isInFrame && (
        <Button variant="outline" render={<Link to="/" activeOptions={{ exact: true }} />}>
          Ir al inicio
        </Button>
      )}
    </Notice>
  );
};

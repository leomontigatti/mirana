import type { Plugin } from "vite-plus";

/**
 * Refuses a build that is not a production one. Vite takes `import.meta.env.DEV` from
 * `NODE_ENV`, whatever the mode, so a `NODE_ENV=development` left in a shell or a `.env` would
 * build what only the dev server may serve, the dev sign-in among it.
 */
export function productionBuild(): Plugin {
  return {
    name: "production-build",
    configResolved({ command, isProduction }) {
      if (command === "build" && !isProduction) {
        throw new Error(
          "A build needs NODE_ENV unset or `production`: this one would be a development build.",
        );
      }
    },
  };
}

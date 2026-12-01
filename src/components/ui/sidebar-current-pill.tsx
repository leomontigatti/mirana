import * as React from "react";

// Local addition: one pill behind the current page's link, which slides to the
// next link when the current page changes, as a single element moving rather
// than one link's background fading into another's.
export function SidebarCurrentPill() {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const pill = ref.current;
    const content = pill?.parentElement;
    if (!pill || !content) {
      return;
    }
    const sizes = new ResizeObserver(() => place());

    function place() {
      if (!pill || !content) {
        return;
      }
      const current = content.querySelector(
        "[data-sidebar=menu-button][data-active], [data-sidebar=menu-sub-button][data-active]",
      );
      if (!current) {
        pill.dataset.hidden = "";
        return;
      }
      const box = current.getBoundingClientRect();
      const frame = content.getBoundingClientRect();
      pill.style.setProperty("--pill-x", `${box.left - frame.left + content.scrollLeft}px`);
      pill.style.setProperty("--pill-y", `${box.top - frame.top + content.scrollTop}px`);
      pill.style.setProperty("--pill-width", `${box.width}px`);
      pill.style.setProperty("--pill-height", `${box.height}px`);
      delete pill.dataset.hidden;
    }

    function watchSizes() {
      sizes.disconnect();
      for (const menu of content?.querySelectorAll(
        "[data-sidebar=menu], [data-sidebar=menu-button]",
      ) ?? []) {
        sizes.observe(menu);
      }
    }

    const changes = new MutationObserver(() => {
      watchSizes();
      place();
    });
    changes.observe(content, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-active"],
    });
    watchSizes();
    place();
    // The first place is where it starts: only a later move slides.
    const frame = requestAnimationFrame(() => {
      pill.dataset.placed = "";
    });
    return () => {
      cancelAnimationFrame(frame);
      changes.disconnect();
      sizes.disconnect();
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      data-hidden=""
      className="sidebar-current-pill pointer-events-none absolute top-0 left-0 rounded-md data-hidden:opacity-0 data-placed:transition-[translate,width,height,opacity] data-placed:duration-200 data-placed:ease-linear"
    />
  );
}

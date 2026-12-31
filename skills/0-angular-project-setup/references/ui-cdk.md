## UI: CDK + Tailwind

- **Design tokens** (colours, fonts, radii, control height) live in the `@theme` block of `src/styles.css`. Components use the resulting classes (`bg-primary`, `text-on-surface-muted`, `rounded-base`, `h-control`), never raw colour values.
- **Shared components** live in `shared/ui/`, one per control, built when a second place needs them. They cover every state: hover, `focus-visible`, disabled, loading, error.
- **Buttons** are an attribute directive on the native element (`button[appButton], a[appButton]`) that sets the classes, so focus, keyboard and form behaviour stay native. **Form fields** (label, input, error message, `aria-describedby`) are components implementing `FormValueControl<T>`.
- **Native elements first**: `<button>`, `<input>`, `<select>`, `<dialog>` and `<details>` already handle focus and keyboard. Use the CDK where they fall short; it supplies behaviour and accessibility, and Tailwind supplies all of the appearance:

  | Need | CDK |
  | :--- | :--- |
  | Modal with data and a result, focus trapped and restored | `Dialog` (`@angular/cdk/dialog`) |
  | Menu, context menu | `CdkMenu`, `CdkMenuTrigger` |
  | Custom select, multi-select | `CdkListbox` with `CdkConnectedOverlay` |
  | Tooltip, popover, dropdown panel | `CdkConnectedOverlay` |
  | Table with sticky or dynamic columns | `CdkTable` |
  | Long lists, drag and drop | `CdkVirtualScrollViewport`, `CdkDropList` |
  | Screen reader messages, responsive logic | `LiveAnnouncer`, `BreakpointObserver` |

- The overlay positioning styles load by themselves; `overlay-prebuilt.css` is not needed.
- **Icons**: SVG files from the design. Ask before adding an icon package.
- Material is not installed. When a date range picker or similar would take days to build, propose adding it instead of hand-building.

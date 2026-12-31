## UI: Angular Material, Tailwind for Layout

- **Division of labour**: Material provides the components; Tailwind handles layout, spacing and responsiveness. Tailwind 4 writes its classes inside a CSS layer and Material's styles are unlayered, so a Tailwind class on a Material element loses (for example `w-64` on `mat-sidenav`) without any warning.
- **Component appearance** changes only in `src/material-theme.scss`, through `mat.theme()` and the `mat.<component>-overrides()` mixins.
- **Colours** come from the theme's tokens, in Tailwind as `bg-(--mat-sys-surface-container-low)` or `text-(--mat-sys-error)`.
- **Icons**: `<mat-icon>name</mat-icon>` with the self-hosted Material Symbols font. An icon-only button needs an `aria-label`.
- **Field errors**: put `<mat-error>{{ field().errors()[0]?.message }}</mat-error>` inside `mat-form-field`; Material decides when to show it.
- **Side navigation**: Material's default width covers a 360px screen. Set it with an override and switch the mode at Tailwind's `md` breakpoint:

  ```scss
  @include mat.sidenav-overrides(
    (
      container-width: 16rem,
      container-background-color: var(--mat-sys-surface-container-low),
    )
  );
  ```

  ```ts
  private readonly breakpoints = inject(BreakpointObserver);
  protected readonly isHandset = toSignal(
    this.breakpoints.observe('(width < 48rem)').pipe(map((state) => state.matches)),
    { initialValue: this.breakpoints.isMatched('(width < 48rem)') },
  );
  protected readonly menuOpen = linkedSignal(() => !this.isHandset());
  ```

  ```html
  <mat-sidenav
    [mode]="isHandset() ? 'over' : 'side'"
    [opened]="menuOpen()"
    (openedChange)="menuOpen.set($event)"
  >
  ```

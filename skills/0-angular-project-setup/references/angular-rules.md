# Angular Rules

Paths are relative to the frontend directory. Rules marked *(lint)* fail `pnpm lint`.

## Layout

| Directory (`src/app/`) | Content |
| :--- | :--- |
| `core/` | App-wide infrastructure: `api/` generated types, `http/` error messages, `auth/` when present |
| `shared/` | Reusable components without business knowledge |
| `layout/` | The shell around the pages |
| `features/{module}/` | Pages and the module's `*-api.ts`; module names follow the backend (without one, the routes in the documents), in kebab-case |

Create a module's folder with its first feature. Every feature route is lazy (`loadComponent` / `loadChildren`).

## Components and State

- **Standalone** *(lint)*: components, directives and pipes are standalone by default, so leave the `standalone` flag out.
- **Zoneless + OnPush** *(lint rejects `Eager`)*: both are Angular defaults, so leave `changeDetection` out. A view refreshes only when a signal its template reads changes; whatever a template shows therefore lives in a signal. Assigning a plain field leaves the screen stale without any error.
- **Signal APIs** *(lint)*: `input()`, `output()`, `model()`, `viewChild()`.
- **Derived state** is a `computed()`; use `linkedSignal()` when the user may override the derived value. `effect()` only pushes state out to something that is not a signal (storage, canvas, a third-party widget).
- **Services**: `@Service()` with `inject()`.
- **Reading data**: `httpResource()`, exposed by the module's `*-api.ts`. It refetches when the signals in its request change and cancels the outdated request. Check `hasValue()` before `value()`: reading `value()` in the error state throws.
- **Writing data**: `HttpClient` plus `firstValueFrom()` in the event handler. `httpResource()` may cancel a request in flight, which a write must not risk.

```ts
@Service()
export class OrderApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/api/orders`;

  /** 必須在 injection context（例如欄位初始化）呼叫。 */
  list(page: Signal<number>) {
    return httpResource<GetOrdersResponse>(() => ({ url: this.baseUrl, params: { page: page() } }));
  }

  create(request: CreateOrderRequest): Observable<CreateOrderResponse> {
    return this.http.post<CreateOrderResponse>(this.baseUrl, request);
  }
}
```

### NgRx SignalStore (only when it pays off)

Start with signals in the component, or in an `@Service()` once several components share them. Move one feature's state to a SignalStore when at least two of these hold:

- several routes read it (a multi-step flow, a list and detail that edit the same data);
- several places change it;
- derived values, loading state and saved data have to stay consistent with each other.

Data that is only fetched and displayed never qualifies; `httpResource()` already holds its value, loading and error state.

- Install: `pnpm add @ngrx/signals@^<Angular major>`. NgRx publishes a new major some time after Angular; when the matching one does not exist yet, stay with an `@Service()`.
- Place it at `features/{module}/{name}-store.ts` and record the choice in the README's technology table.
- Provide it in the `providers` of the flow's parent route, where both the pages and the route guards can inject it, and add `withAutoCleanupInjectors()` (Angular 22.2+) to `provideRouter()`. That feature destroys the store when the user leaves the flow; without it a route keeps its store and old data reappears.
- A change of route parameter alone (`/events/1/…` to `/events/2/…`) reuses the route and its store. Let the parent route's guard call a method that resets the state for a different id.
- A form needs a writable model and store state is read-only: seed the page's model from the store, and stream changes back with a `signalMethod()`. Every way of leaving the page then keeps the data, the browser's back button included.

```ts
export const RegistrationStore = signalStore(
  withState<RegistrationState>({ eventId: '', attendees: [] }),
  withComputed(({ attendees }) => ({ total: computed(() => attendees().length) })),
  withMethods((store) => ({
    /** 由路由守衛呼叫；換成另一場活動時清除已填的資料。 */
    start: (eventId: string) => {
      if (eventId !== store.eventId()) patchState(store, { eventId, attendees: [] });
    },
    syncAttendees: signalMethod<Attendee[]>((attendees) => patchState(store, { attendees })),
  })),
);

// 頁面元件
private readonly store = inject(RegistrationStore);
private readonly model = signal(this.store.attendees());

constructor() {
  this.store.syncAttendees(this.model); // 傳入 signal，之後每次修改都會存進 store
}
```

## Forms

Signal Forms (`@angular/forms/signals`) *(lint rejects `@angular/forms`)*. Validation rules and messages match the backend validator; where the backend has only its library's English default, write the message in Traditional Chinese and report the difference. Set the submit handler in `submission.action`: it runs only when the form is valid, `submitting()` covers its duration, and the errors it returns appear on the fields. `onInvalid` moves the focus to the first error, which may be off screen on a phone.

```ts
private readonly model = signal<CreateOrderRequest>({ customerName: '', quantity: 1 });

protected readonly orderForm = form(
  this.model,
  (path) => {
    required(path.customerName, { message: '請輸入客戶名稱。' });
    min(path.quantity, 1, { message: '數量至少為 1。' });
  },
  {
    submission: {
      action: () => this.save(),
      onInvalid: (field) => field().errorSummary()[0]?.fieldTree().focusBoundControl(),
    },
  },
);

private async save(): Promise<TreeValidationResult> {
  try {
    await firstValueFrom(this.orderApi.create(this.model()));
    return undefined;
  } catch (error) {
    const fields: Record<string, FieldTree<unknown>> = {
      customerName: this.orderForm.customerName,
      quantity: this.orderForm.quantity,
    };
    const fieldErrors = toFieldErrors(error)
      .filter(({ name }) => name in fields)
      .map(({ name, message }) => ({ kind: 'server', message, fieldTree: fields[name] }));
    if (fieldErrors.length === 0) this.errorMessage.set(toErrorMessage(error));
    return fieldErrors;
  }
}
```

```html
<form [formRoot]="orderForm">
  <input [formField]="orderForm.customerName" />
  @if (orderForm.customerName().touched() && orderForm.customerName().invalid()) {
    <p role="alert">{{ orderForm.customerName().errors()[0]?.message }}</p>
  }
  <button type="submit" [disabled]="orderForm().submitting()">儲存</button>
</form>
```

Import `FormRoot` and `FormField`. A custom control implements `FormValueControl<T>` and then works with `[formField]`, which binds the members that exist:

- `readonly value = model<T>(…)`, the only required one;
- inputs `errors`, `touched`, `disabled`, `required` (`input(false)`, or `input<readonly ValidationError.WithOptionalFieldTree[]>([])` for `errors`);
- `readonly touch = output()`, emitted on blur;
- `focus()`, and `reset()` when the control holds state of its own. `field().reset(value)` calls it and clears `touched` as well.

## API

- `pnpm api:types` writes the types to `core/api/types.gen.ts` from the running backend's OpenAPI document. Commit the file; change the backend and regenerate instead of editing it.
- Services are hand-written in `features/{module}/*-api.ts`. After adding or changing a backend endpoint, in the same change: run `pnpm api:types`, read the OpenAPI document to confirm route and method (the compiler cannot catch a wrong one), and update the service.
- A numeric field typed `number | string` means the backend describes numbers as strings too. Set `NumberHandling = JsonNumberHandling.Strict` in the backend's `ConfigureHttpJsonOptions`, then regenerate. The API then rejects numbers sent as strings (`"1"`) with 400.
- **Uploads**: build the `FormData` in the service and keep its fields flat; ASP.NET does not bind a nested object sent as a JSON part. `HttpClient` uses fetch, which reports no upload progress; a progress bar needs `provideHttpClient(withXhr())`.
- **Errors**: show messages with `toErrorMessage()` and field errors with `toFieldErrors()` from `core/http/problem-details.ts`.

## Page Requirements

- Every page works at 360px width without horizontal scrolling.
- Fonts and icons are self-hosted; pages load nothing from external CDNs. A script that only works from its vendor (reCAPTCHA, a payment form) is the exception, and is loaded only by the page that needs it.
- Dates are shown with the `date` pipe, which is fixed to the time zone in `app.config.ts`.

## Tests

- Vitest with jsdom: `pnpm test --watch=false`. Wait with `await fixture.whenStable()`; it is the zoneless replacement for manual `detectChanges()`. It does not wait for a promise your code awaits; use `vi.waitFor()` for that. Signal Forms tags the items of array values with an internal symbol, so compare them with `toMatchObject()`, not `toEqual()`. `RouterTestingHarness` covers guards and multi-page flows.
- jsdom has no `matchMedia` and no `navigator.locks`; stub them. `BreakpointObserver` also needs `addListener` and `removeListener` on the stub.
- jsdom is not a browser: verify cookies, layout and anything across tabs in a real one.

## Before Completion

`pnpm lint`, `pnpm test --watch=false` and `pnpm build` all pass.

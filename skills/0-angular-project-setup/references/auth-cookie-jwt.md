## Auth: Cookie JWT

`core/auth/` handles cookies, the XSRF header, token refresh and the redirect to the login page.

- Only `core/auth/` calls `/api/auth/refresh` or sets the cookie and XSRF options. The login response's `accessToken` is for non-browser clients; the frontend neither reads nor stores it.
- **One refresh at a time, across tabs.** The backend has no grace period: the same refresh token sent twice counts as theft and ends the session. Web Locks queue the tabs.
- **Compare with the XSRF token the request was sent with**, not the one present when the 401 arrives. Otherwise a late 401 triggers a second refresh, which invalidates the token other resent requests carry (403).
- **A 403 whose XSRF token changed after sending is resent once.** Another tab finished refreshing between writing the header and sending the cookie. The backend rejected it before doing any work, so resending is safe.
- `authGuard` only prevents a flash of protected pages; the backend decides on permissions.
- jsdom cannot show these races. After changing `core/auth/`, test in a real browser with two tabs whose access token expires at the same time.

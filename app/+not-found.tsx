// app/+not-found.tsx
// A link to a screen that no longer exists (old sign-up, verify or reset-password links) goes to
// the start, which opens the dashboard or the sign-in screen.
import { Redirect } from "expo-router";

export default function NotFound() {
    return <Redirect href="/" />;
}

// app/(auth)/login.tsx
//
// Sign in. OzSave accounts come only from Sign in with Apple and Google: the server makes the
// account the first time and signs in the same account after that, so there's no separate sign-up.
import React, { useState } from "react";
import { AuthHeader, AuthScreen } from "../../src/modules/auth/ui";
import { GoogleSignInButton } from "../../src/modules/auth/GoogleSignInButton";
import { AppleSignInButton } from "../../src/modules/auth/AppleSignInButton";
import { TestSignInPanel } from "../../src/modules/auth/TestSignInPanel";

export default function Login() {
    const [googleBusy, setGoogleBusy] = useState(false);
    const [appleBusy, setAppleBusy] = useState(false);

    return (
        <AuthScreen>
            <AuthHeader title="Welcome" subtitle="Sign in to OzSave" />

            <AppleSignInButton disabled={googleBusy} onBusy={setAppleBusy} />
            <GoogleSignInButton disabled={appleBusy} onBusy={setGoogleBusy} />

            {/* development builds only: dummy accounts on the local test server */}
            {__DEV__ ? <TestSignInPanel /> : null}
        </AuthScreen>
    );
}

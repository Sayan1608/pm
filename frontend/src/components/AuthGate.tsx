"use client";

import { useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { SignIn } from "@/components/SignIn";

export const AuthGate = () => {
  const [isSignedIn, setIsSignedIn] = useState(false);

  if (!isSignedIn) {
    return <SignIn onSignIn={() => setIsSignedIn(true)} />;
  }

  return <KanbanBoard onSignOut={() => setIsSignedIn(false)} />;
};

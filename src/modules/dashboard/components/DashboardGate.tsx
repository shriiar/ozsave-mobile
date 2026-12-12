// src/modules/dashboard/components/DashboardGate.tsx
import React from "react";
import { useAuth } from "../../../context/AuthContext";
import DashboardSkeleton from "./DashboardSkeleton"; 
import DashboardProvider from "./DashboardProvider";

export default function DashboardGate() {
  const { user, loading } = useAuth();

  if (loading) return <DashboardSkeleton />;

  // No house: still your own dashboard (costs and income are yours); it adds a card about joining a house
  return <DashboardProvider house={user?.house ?? null} />;
}
import React from "react";
import { StatusPage } from "@/components/pages/StatusPage";

export default function NotFound() {
  return (
    <StatusPage
      id="nf-title"
      eyebrow="Error 404"
      mark="404"
      title="This page took a wrong turn."
      body="The page doesn't exist or has moved. Shop the routines, or read about the skin scan in our app."
    />
  );
}

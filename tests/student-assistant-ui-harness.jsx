import React from "react";
import { createRoot } from "react-dom/client";
import StudentAssistant from "../src/StudentAssistant";

createRoot(document.getElementById("root")).render(
  <StudentAssistant API="/test-api" />
);

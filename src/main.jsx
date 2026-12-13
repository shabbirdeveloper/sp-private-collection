import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import "./index.css";
import CollectionPage from "./pages/CollectionPage.jsx";
import AdminPage from "./pages/AdminPage.jsx";

function Blank() {
  return (
    <div className="flex min-h-screen items-center justify-center px-6 text-center text-sm text-charcoal/50">
      This page is private.
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/v/:token" element={<CollectionPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Blank />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);

import { Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "./base.css";

const Landing = lazy(() => import("./Landing"));
const Terminal = lazy(() => import("./Terminal"));

createRoot(document.getElementById("root")!).render(<Suspense fallback={null}>{/^\/app\/?$/.test(location.pathname) ? <Terminal /> : <Landing />}</Suspense>);

import { Outlet } from "react-router-dom";

export function AppLayoutStub() {
 return (
 <div style={{ padding: '2rem' }}>
 <h1>App Layout Stub</h1>
 <Outlet />
 </div>
 );
}
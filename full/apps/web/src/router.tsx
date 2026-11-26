import { createBrowserRouter } from "react-router-dom";

import { ProtectedRoute } from "./components/ProtectedRoute";
import { AdminPage } from "./pages/AdminPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RegisterPage } from "./pages/RegisterPage";
import { TodosPage } from "./pages/TodosPage";

export const router = createBrowserRouter([
	{
		path: "/login",
		element: <LoginPage />,
	},
	{
		path: "/register",
		element: <RegisterPage />,
	},
	{
		element: <ProtectedRoute />,
		children: [
			{
				path: "/",
				element: <DashboardPage />,
			},
			{
				path: "/todos",
				element: <TodosPage />,
			},
		],
	},
	{
		element: <ProtectedRoute roles={["ADMIN"]} />,
		children: [
			{
				path: "/admin",
				element: <AdminPage />,
			},
		],
	},
	{
		path: "*",
		element: <NotFoundPage />,
	},
]);

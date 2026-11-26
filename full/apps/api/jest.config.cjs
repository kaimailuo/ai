/** @type {import('jest').Config} */
module.exports = {
	rootDir: ".",
	testEnvironment: "node",
	testMatch: ["<rootDir>/src/**/*.spec.ts"],
	transform: {
		"^.+\\.ts$": [
			"ts-jest",
			{
				tsconfig: "<rootDir>/tsconfig.json",
			},
		],
	},
	moduleFileExtensions: ["ts", "js", "json"],
	collectCoverageFrom: ["src/**/*.ts", "!src/main.ts", "!src/**/*.module.ts"],
};

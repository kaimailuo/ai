import { afterEach, describe, expect, it } from "vitest";

import { clearStoredTokens, getStoredTokens, setStoredTokens } from "./token-storage";

describe("token-storage", () => {
	afterEach(() => {
		localStorage.clear();
	});

	it("应写入并读取 token", () => {
		setStoredTokens({ accessToken: "a-token", refreshToken: "r-token" });

		const result = getStoredTokens();
		expect(result.accessToken).toBe("a-token");
		expect(result.refreshToken).toBe("r-token");
	});

	it("应清空 token", () => {
		setStoredTokens({ accessToken: "a-token", refreshToken: "r-token" });
		clearStoredTokens();

		expect(getStoredTokens()).toEqual({ accessToken: null, refreshToken: null });
	});
});

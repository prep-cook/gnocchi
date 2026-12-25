// The dashboard's sign-in form, as the browser checks fill it. The field is found by role: its
// label alone also matches the "Show management key" button beside it.
export async function signIn(page, key) {
  await page.getByRole("textbox", { name: /Management key/ }).fill(key);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
}

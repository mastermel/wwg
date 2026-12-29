import { apiAs } from "./support/api.ts";
import { scan } from "./support/axe.ts";
import { expect, test } from "./support/fixtures.ts";
import { holdAndSubmit, holdForArmy, startedCampaign } from "./support/turns.ts";

test("the Umpire shapes a sighting as the turn starts, and the commander sees it", async ({
  signUp,
}) => {
  test.slow();
  const umpire = await signUp("Ada");
  const commander = await signUp("Bob");
  // The Prussians' brigade next to the Guard, at (0, 0).
  const { campaignUrl, campaignId, armyId, enemyArmyId } = await startedCampaign(
    umpire,
    commander,
    "Ligny",
    4828,
    { enemyAt: { q: 1, r: 0 } },
  );
  await holdAndSubmit(commander, campaignId, armyId);
  const api = await apiAs(umpire.page);
  const turns = await api.get<{ id: string; open: boolean }[]>(`/api/armies/${armyId}/turns`);
  await api.post(`/api/army-turns/${turns.find((t) => t.open)?.id ?? ""}/approve`, null);
  await holdForArmy(umpire, campaignId, enemyArmyId ?? "");

  const page = umpire.page;
  await page.goto(`${campaignUrl}/map`);
  await page.getByRole("button", { name: "Start turn 2" }).click();
  const dialog = page.getByRole("dialog", { name: "Start turn 2?" });
  const sighting = dialog.getByRole("group", { name: "Armée du Nord sees Hex (1, 0)" });
  await expect(sighting).toContainText("1st Brigade (Line Infantry, 20 points)");
  expect(await scan(page, "start turn, sightings")).toEqual([]);
  await dialog.getByRole("button", { name: "Start turn 2" }).click();
  await expect(page.getByText("Turn 2 has started.")).toBeVisible();

  await commander.page.goto(`${campaignUrl}/map`);
  await expect(commander.page.getByRole("list", { name: "Sightings" })).toContainText(
    "Hex (1, 0): Prussian I Corps: 1 line infantry, a small force.",
  );
  await expect(
    commander.page.getByRole("button", { name: /^Turn 2 \(open\):.*, enemy sighted$/ }),
  ).toBeVisible();
  expect(await scan(commander.page, "map, a sighting")).toEqual([]);
});

test("allies sight each other unit by unit, and one is added by hand", async ({ signUp }) => {
  test.slow();
  const umpire = await signUp("Ada");
  const bob = await signUp("Bob");
  const cy = await signUp("Cy");
  // Grouchy's Wing next to the Guard, at (0, 0); the Reserve Artillery, at (−1, 1), out of its sight.
  const { campaignUrl, campaignId, armyId, allyArmyId } = await startedCampaign(
    umpire,
    bob,
    "Wavre",
    4828,
    { ally: { commander: cy, at: { q: 1, r: 0 } } },
  );
  await holdAndSubmit(bob, campaignId, armyId);
  const api = await apiAs(umpire.page);
  const turns = await api.get<{ id: string; open: boolean }[]>(`/api/armies/${armyId}/turns`);
  await api.post(`/api/army-turns/${turns.find((t) => t.open)?.id ?? ""}/approve`, null);
  await holdForArmy(umpire, campaignId, allyArmyId ?? "");

  const page = umpire.page;
  await page.goto(`${campaignUrl}/map`);
  await page.getByRole("button", { name: "Start turn 2" }).click();
  const dialog = page.getByRole("dialog", { name: "Start turn 2?" });
  await expect(dialog.getByText("Allies in sight")).toBeVisible();
  const allies = dialog.getByRole("group", { name: "Armée du Nord sees allies in Hex (1, 0)" });
  await expect(allies).toContainText("IV Corps (Line Infantry, 40 points)");
  // Told in full (decision 0058): only included or skipped.
  await expect(allies.getByRole("checkbox")).toHaveCount(1);
  await expect(allies.getByText("Strength")).toHaveCount(0);
  await expect(
    dialog.getByRole("group", { name: "Grouchy's Wing sees allies in Hex (0, 0)" }),
  ).toContainText("Imperial Guard");
  await dialog.getByRole("button", { name: "Add a sighting (spies, scouts)" }).click();
  await dialog.getByRole("combobox", { name: "Army told" }).click();
  await dialog.getByRole("option", { name: "Grouchy's Wing" }).click();
  await dialog.getByRole("combobox", { name: "What it's told of" }).click();
  await dialog.getByRole("option", { name: "Hex (−1, 1): Reserve Artillery" }).click();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(
    dialog.getByRole("group", { name: "Grouchy's Wing sees allies in Hex (−1, 1)" }),
  ).toContainText("Added");
  expect(await scan(page, "start turn, allied sightings")).toEqual([]);
  await dialog.getByRole("button", { name: "Start turn 2" }).click();
  await expect(page.getByText("Turn 2 has started.")).toBeVisible();

  await bob.page.goto(`${campaignUrl}/map`);
  await expect(bob.page.getByRole("list", { name: "Allied sightings" })).toContainText(
    "Hex (1, 0): Grouchy's Wing: IV Corps (line infantry, 40 points) and Grouchy (commander).",
  );
  await expect(
    bob.page.getByRole("button", { name: /^Turn 2 \(open\):.*, allies sighted$/ }),
  ).toBeVisible();
  expect(await scan(bob.page, "map, allied sightings")).toEqual([]);

  await cy.page.goto(`${campaignUrl}/map`);
  const cys = cy.page.getByRole("list", { name: "Allied sightings" });
  await expect(cys).toContainText("Hex (0, 0): Armée du Nord:");
  await expect(cys).toContainText("Hex (0, 0): Armée du Nord: Imperial Guard (");
  await expect(cys).toContainText("Hex (−1, 1): Armée du Nord: Reserve Artillery (foot artillery");
  await expect(cys).toContainText("(reported)");
});

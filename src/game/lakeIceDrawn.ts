/**
 * The ice cover to draw on a lake: the sim's (the 14-day cold, sim/waterfront `lakeIce`) held to the season the player sees. A view that shows summer (a forced season, the QA frames)
 * never draws a lake frozen because the clock stands in January: the near-white island lake of overlap 102. Where the shown season has no ice at all the lake is open.
 */
export function lakeIceDrawn(sim: number, shownSeasonIce: number): number {
  return shownSeasonIce < 0.02 ? 0 : sim;
}

// Run one company from start to finish, with the referee watching.

import { Referee } from "./referee";
import { StatsKeeper } from "./stats";
import { createCompany, type Company, type CompanyOptions } from "./world";

export interface RunResult {
  company: Company;
  referee: Referee;
  stats: StatsKeeper["stats"];
}

function watch(company: Company) {
  const referee = new Referee();
  const keeper = new StatsKeeper();
  company.onEvent((e) => {
    referee.observe(e);
    keeper.observe(e);
  });
  return { company, referee, stats: keeper.stats };
}

export const openCompany = (opts: CompanyOptions): RunResult => watch(createCompany(opts));

export function runCompany(opts: CompanyOptions, minutes = 20): RunResult {
  const run = openCompany(opts);
  run.company.advance(minutes * 60_000);
  run.referee.finish(run.company.clock.now);
  return run;
}

/** Same, for brains that need time to answer. */
export async function runCompanyAsync(opts: CompanyOptions, minutes = 20): Promise<RunResult> {
  const run = openCompany(opts);
  await run.company.advanceAsync(minutes * 60_000);
  run.referee.finish(run.company.clock.now);
  return run;
}

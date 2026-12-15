import { AppDataSource } from '../config/database';
import { ProspectOptionSets, ProspectOptionCategory, PROSPECT_OPTION_CATEGORIES } from '../utils/prospecting';

// Active options per category. Read on every questionnaire save and list, so a change
// in the master takes effect at once.
export async function activeProspectOptions(): Promise<ProspectOptionSets> {
  const rows: Array<{ category: ProspectOptionCategory; name: string }> = await AppDataSource.query(
    `SELECT category, name FROM prospect_options WHERE "isActive" = TRUE ORDER BY category, (substring(name from '^[0-9]+'))::int NULLS LAST, name`
  );
  const sets: ProspectOptionSets = { businessType: [], employeeBand: [] };
  for (const r of rows) {
    if (r.category === 'businessType') sets.businessType.push(r.name);
    else if (r.category === 'employeeBand') sets.employeeBand.push(r.name);
  }
  // The Prospecting switch in the Question Master. No row means optional.
  const [setting] = await AppDataSource.query(`SELECT mandatory FROM questionnaire_stage_settings WHERE stage = 'Prospecting'`);
  sets.mandatory = setting ? !!setting.mandatory : false;
  return sets;
}

export function isProspectOptionCategory(v: unknown): v is ProspectOptionCategory {
  return (PROSPECT_OPTION_CATEGORIES as readonly string[]).includes(v as string);
}

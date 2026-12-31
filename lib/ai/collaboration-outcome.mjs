/**
 * A collaboration is complete only after specialist work and Zeus synthesis
 * both finish. Otherwise the worker must retain failed/partial state.
 * @param {{completedTurns:number,synthesisCompleted:boolean}} input
 */
export function canMarkCollaborationCompleted(input) {
  return Number.isInteger(input.completedTurns) &&
    input.completedTurns > 0 &&
    input.synthesisCompleted === true;
}

/**
 * Return a truthful status summary for a failed worker run.
 * @param {{specialistContributions:number,synthesisSaved:boolean}} input
 */
export function failedCollaborationSummary(input) {
  if (input.synthesisSaved) {
    return "A Zeus synthesis was saved, but the collaboration's final status update failed. Review the saved result; operational completion was not confirmed.";
  }
  if (input.specialistContributions > 0) {
    return `PARTIAL RESULT: ${input.specialistContributions} specialist contribution(s) were saved, but Zeus synthesis did not complete. Review the specialist messages in the Command Room. This cycle is failed and must not be treated as a completed report.`;
  }
  return null;
}

export {
  buildChaptersFromBlocks,
  synthesizeNotebookLessonPython,
} from '../../shared/notebookDetail.ts';
export {
  applyChapterSelectionToCode,
  estimateSceneObjectCounts,
  extractChaptersFromCode,
  fixCodeWithGenerator,
  GENERATOR_ENGINE_HEADER,
  runExtendedStaticCheck,
  type ExtendedStaticCheckResult,
  type SceneObjectCountEntry,
  type StaticCheckIssue,
  type StaticIssueCode,
  type StaticIssueSeverity,
} from '../../shared/manimStaticCheck.ts';
export {
  estimateLessonRenderDuration,
  type ChapterSpec,
  type RenderEstimateAssessment,
  type RenderQualityPreset,
} from '../../shared/studioOptions.ts';

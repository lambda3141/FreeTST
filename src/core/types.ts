export type QuestionType = 'MultipleChoice' | 'ShortAnswer';

export type ViewMode = 'design' | 'document' | 'answerSheet' | 'solution';

export interface ChoiceItem {
  id: string;
  text: string;
  rtf?: string;
  isCorrect: boolean;
  locked: boolean;
  active: number;
  rawProperties?: Record<string, { type: string; value: string }>;
}

export interface BaseQuestionItem {
  id: string; // ItemGuid
  type: QuestionType;
  stem: string; // TextString1
  stemRtf?: string; // TextRtf1
  marks: number; // MarksValue
  isActive: boolean; // IsActive
  isSample: boolean; // IsSample
  keepTogether: boolean; // KeepTogether
  notes: string; // Notes
  level: string;
  category: string;
  group: string;
  originalIndex: number;
  rawProperties?: Record<string, { type: string; value: string }>;
}

export interface MultipleChoiceItem extends BaseQuestionItem {
  type: 'MultipleChoice';
  choices: ChoiceItem[];
  numberOfChoicesColumns: number;
  randomActivation: boolean;
  randomActivationLimit: number;
}

export interface ShortAnswerItem extends BaseQuestionItem {
  type: 'ShortAnswer';
  answer: string; // TextString2
  answerRtf?: string; // TextRtf2
  autoLines: boolean; // AutoLines
  extraLines: number; // ExtraLines
}

export type QuestionItem = MultipleChoiceItem | ShortAnswerItem;

export interface HeaderFooterConfig {
  visible: boolean;
  startPage: number;
  field1: string; // Left
  field2: string; // Center
  field3: string; // Right
}

export interface TitleGroupConfig {
  visible: boolean;
  title: string;
  instructions: string;
  showNameLine: boolean;
  showDateLine: boolean;
  showClassLine: boolean;
  field1Label?: string;
  field2Label?: string;
  field3Label?: string;
}

export interface PageSettings {
  paperSizeKind: 'Letter' | 'A4' | 'Legal' | string;
  paperWidth: number; // hundredths of an inch (Letter = 850, A4 = 827)
  paperHeight: number; // hundredths of an inch (Letter = 1100, A4 = 1169)
  marginLeft: number; // hundredths of an inch
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  landscape: boolean;
}

export interface DocumentOptions {
  columns: number; // 1 or 2 (Schoolhouse stores 0 = 1 col, 1 = 2 cols)
  columnLineVisible: boolean;
  showMarks: boolean;
  marksAlignment: 'Right' | 'Left' | 'Inline';
  marksFormat: 'Horizontal' | 'Brackets' | 'Parentheses';
  answerLinesVisible: boolean;
  keyTextColor: string; // hex e.g. '#cc0000'
  mcColumns: number; // 1 or 2
  mcLettering: 'UpperAlpha' | 'LowerAlpha' | 'Numeric';
  mcAnswerCirclesVisible: boolean;
  fontFamily: string;
  fontSizePt: number;
  pageSettings: PageSettings;
  header: HeaderFooterConfig;
  footer: HeaderFooterConfig;
  titleGroup: TitleGroupConfig;
}

export interface SolutionOptions {
  hiddenTextColor: string;
  hiddenTextLeader: string;
  hideShortAnswer: boolean;
  hideLongAnswer: boolean;
  hideMultiPartAnswer: boolean;
  showNotes: boolean;
  notesLeader: string;
}

export interface AnswerSheetOptions {
  columns: number;
  showMarks: boolean;
  showBubbles: boolean;
  header: HeaderFooterConfig;
  footer: HeaderFooterConfig;
  titleGroup: TitleGroupConfig;
}

export interface TestInfo {
  application: string;
  versionMajor: number;
  versionMinor: number;
  versionBuild: number;
  versionRevision: number;
  fileType: string;
}

export interface TestOptions {
  isRightToLeft: boolean;
  currentTestVersion: number;
  serialNumber: string;
}

export interface PreservedUnknownNode {
  index: number;
  tagName: string;
  rawXml: string;
}

export interface TestDocument {
  info: TestInfo;
  testOptions: TestOptions;
  documentOptions: DocumentOptions;
  answerSheetOptions: AnswerSheetOptions;
  solutionOptions: SolutionOptions;
  items: QuestionItem[];
  /**
   * Preserved raw XML string or parsed DOM structure from the original .tst file
   * so untouched sections (Thumbnail, AnswerSheetZGOptions, DefaultFonts, etc.)
   * survive lossless two-way round-trip serialization.
   */
  rawXmlSource?: string;
  /**
   * Preserved raw XML of unsupported <TestData> elements (e.g. SectionTitle,
   * TextBlock, Matching, TrueFalse) along with their item-slot index so opening
   * and saving a .tst file never silently deletes them.
   */
  preservedUnknownNodes?: Array<{ index: number; tagName: string; rawXml: string }>;
}

export type TxtImportFormat = 'mcq' | 'saq' | 'mixed' | 'auto';

export interface TxtImportWarning {
  blockIndex: number;
  lineNumber: number;
  message: string;
  rawText: string;
}

export interface TxtImportResult {
  detectedFormat: 'mcq' | 'saq' | 'mixed';
  items: QuestionItem[];
  warnings: TxtImportWarning[];
}

export interface RandomizeOptions {
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  seed: number;
  versionNumber?: number;
}

export interface DuplicateGroup {
  normalizedStem: string;
  itemIds: string[];
  indices: number[]; // 1-based display indices
  sampleStem: string;
}

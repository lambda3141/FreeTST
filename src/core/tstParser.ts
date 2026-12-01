import type { TestDocument } from './types';

export function createEmptyTestDocument(): TestDocument {
  return {
    info: {
      application: 'Schoolhouse Test 6',
      versionMajor: 6,
      versionMinor: 1,
      versionBuild: 6,
      versionRevision: 0,
      fileType: 'Document',
    },
    testOptions: {
      isRightToLeft: false,
      currentTestVersion: 1,
      serialNumber: String(Math.floor(100000000 + Math.random() * 899999999)),
    },
    documentOptions: {
      columns: 1,
      columnLineVisible: true,
      showMarks: true,
      marksAlignment: 'Right',
      marksFormat: 'Horizontal',
      answerLinesVisible: true,
      keyTextColor: '#cc0000',
      mcColumns: 1,
      mcLettering: 'UpperAlpha',
      mcAnswerCirclesVisible: true,
      fontFamily: 'Calibri',
      fontSizePt: 11,
      pageSettings: {
        paperSizeKind: 'Letter',
        paperWidth: 850,
        paperHeight: 1100,
        marginLeft: 75,
        marginRight: 75,
        marginTop: 75,
        marginBottom: 75,
        landscape: false,
      },
      header: { visible: true, startPage: 2, field1: 'Test', field2: '', field3: '' },
      footer: { visible: true, startPage: 1, field1: '', field2: '', field3: 'page [Page]' },
      titleGroup: {
        visible: true,
        title: 'Test',
        instructions: 'Read the instructions for each section carefully.',
        showNameLine: true,
        showDateLine: true,
        showClassLine: true,
      },
    },
    answerSheetOptions: {
      columns: 2,
      showMarks: true,
      showBubbles: true,
      header: { visible: true, startPage: 2, field1: 'Answer Sheet', field2: '', field3: '' },
      footer: { visible: true, startPage: 1, field1: '', field2: '', field3: 'page [Page]' },
      titleGroup: {
        visible: true,
        title: 'Answer Sheet',
        instructions: '',
        showNameLine: true,
        showDateLine: true,
        showClassLine: true,
      },
    },
    solutionOptions: {
      hiddenTextColor: '#1e90ff',
      hiddenTextLeader: '*',
      hideShortAnswer: false,
      hideLongAnswer: false,
      hideMultiPartAnswer: false,
      showNotes: false,
      notesLeader: 'Notes:',
    },
    items: [],
  };
}

export function parseTstXml(_xml: string): TestDocument {
  return createEmptyTestDocument();
}

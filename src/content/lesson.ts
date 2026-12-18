/**
 * The guided lesson on the Learn page: add two numbers on the kit. Each step
 * is typed into a real kit monitor as the reader scrolls, so every screen they
 * see is what the real thing shows. In `keys`, "\n" is Enter and "~" is Esc.
 */
export interface LessonStep {
  id: string;
  title: string;
  /** What gets typed on the kit in this step, in the kit's own notation. */
  keys: string;
  /** What to show as the typed text in the card, e.g. "MOV AL,25 ⏎". */
  typed: string;
  text: string;
}

export const LESSON_STEPS: LessonStep[] = [
  {
    id: 'power',
    title: 'Switch on',
    keys: '',
    typed: '',
    text: 'This is the kit\'s LCD. ET-86LCD is the monitor, the small program in the kit\'s ROM that talks to you, and > is its prompt: it is waiting for a command. Pressing RESET (or F9 on your keyboard) always brings you back to this screen.',
  },
  {
    id: 'assemble',
    title: 'Open the assembler',
    keys: 'A 1000:0100\n',
    typed: 'A 1000:0100 ⏎',
    text: 'A means assemble: you type instructions, and the kit turns them into machine code. 1000:0100 is where they will be stored, segment 1000H and offset 0100H, which makes the physical address 10100H. That is the sum from the segment addressing demo further down. The LCD now shows that address and waits for your first instruction.',
  },
  {
    id: 'first',
    title: 'Load the first number',
    keys: 'MOV AL,25\n',
    typed: 'MOV AL,25 ⏎',
    text: 'MOV copies a value into a register. This puts 25 into AL, the low half of the AX register. The kit works in hex, so 25 means 25H, which is 37 in everyday numbers. Notice the address moved on from 0100 to 0102: the instruction took two bytes.',
  },
  {
    id: 'add',
    title: 'Add the second number',
    keys: 'ADD AL,17\n',
    typed: 'ADD AL,17 ⏎',
    text: 'ADD takes 17H and adds it to whatever is already in AL. The sum 3CH replaces the 25H, so AL now holds the answer. Nothing is on the screen yet, because the CPU only changes its own registers.',
  },
  {
    id: 'show',
    title: 'Ask the kit to show it',
    keys: 'INT AC\n',
    typed: 'INT AC ⏎',
    text: 'INT AC is a call to the monitor\'s own routine: show AL in the DATA field of the LCD. Without it, the answer would sit in AL where nobody could see it.',
  },
  {
    id: 'stop',
    title: 'Mark the end',
    keys: 'INT 03\n',
    typed: 'INT 03 ⏎',
    text: 'INT 03 is the stop sign. It hands control back to the monitor, so the program does not run on into whatever bytes come next. Every program on the kit ends this way.',
  },
  {
    id: 'leave',
    title: 'Leave the assembler',
    keys: '~',
    typed: 'Esc',
    text: 'Esc on the empty line leaves the assembler, and the > prompt is back. Your program is four instructions and seven bytes, from 1000:0100 to 1000:0106.',
  },
  {
    id: 'check',
    title: 'Read it back',
    keys: 'U 1000:0100\n',
    typed: 'U 1000:0100 ⏎',
    text: 'It is good practice to check what you typed. U (unassemble) reads the bytes in memory back as instructions. Enter shows more lines. You should see exactly your four instructions.',
  },
  {
    id: 'run',
    title: 'Run it',
    keys: '~G 1000:0100\n',
    typed: 'Esc, then G 1000:0100 ⏎',
    text: 'Esc ends the listing, and G means go: start running at 1000:0100. DATA 3C is the answer. BREAK AT INT 03 says the program reached its stop sign, and AX=003C confirms what AL held. In binary it is 0010 0101 plus 0001 0111, which makes 0011 1100: 3CH, or 60 in everyday numbers.',
  },
  {
    id: 'yours',
    title: 'Now it is your turn',
    keys: '',
    typed: '',
    text: 'Open the kit, type the same four lines, and then change the numbers. Try FF and 01 and see what happens in the flags. You can also load this exact program in Pro Mode to watch the registers change one instruction at a time.',
  },
];

/** The same program, written for Pro Mode (which wants an H after hex numbers). */
export const LESSON_PRO_SOURCE = `; Add two numbers: 25H + 17H = 3CH
; Starts at 1000:0100, like the kit
MOV AL, 25H
ADD AL, 17H
INT 0ACH      ; show AL in the DATA field
INT 03H       ; stop
`;

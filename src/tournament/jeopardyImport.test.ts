import { describe, expect, it } from 'vitest';
import { parseJeopardyBoard, parseJeopardyCategory } from './jeopardyImport';

const text = 'Winter\nOne? | First\nTwo? | Second\nThree? | Third\nFour? | Fourth\nFive? | Fifth';

describe('Jeopardy category import', () => {
    it('parses five question and answer pairs in order, allowing blank lines and CRLF', () => {
        expect(parseJeopardyCategory(`\n${text.replaceAll('\n', '\r\n')}\n`)).toEqual({
            name: 'Winter',
            clues: ['First', 'Second', 'Third', 'Fourth', 'Fifth'].map((answer, index) => ({
                question: ['One?', 'Two?', 'Three?', 'Four?', 'Five?'][index], answer
            }))
        });

        describe('Jeopardy board import', () => {
            const category = (index: number): string => `Category ${index}\n${[1, 2, 3, 4, 5].map((n) => `Question ${index}-${n} | Answer ${index}-${n}`).join('\n')}`;
            const board = `${Array.from({ length: 12 }, (_, index) => category(index + 1)).join('\n\n')}\n\nFinal category\nFinal question | Final answer`;

            it('parses both rounds and the final category and pair in order', () => {
                const result = parseJeopardyBoard(board.replaceAll('\n', '\r\n'));
                expect(result.categories).toHaveLength(12);
                expect(result.categories[6]!.name).toBe('Category 7');
                expect(result.categories[6]!.clues[0]).toEqual({ question: 'Question 7-1', answer: 'Answer 7-1' });
                expect(result.categories[11]!.clues[4]).toEqual({ question: 'Question 12-5', answer: 'Answer 12-5' });
                expect(result.final).toEqual({ category: 'Final category', question: 'Final question', answer: 'Final answer' });
            });

            it('rejects malformed, incomplete or oversized boards', () => {
                for (const invalid of [board.replace('Final question | Final answer', ''), `${board}\nExtra`,
                    board.replace('Question 2-1 | Answer 2-1', 'invalid'), board.replace('Final question | Final answer', 'Final question | A | B'),
                    board.replace('Final category', 'x'.repeat(81)), board.replace('Final answer', 'x'.repeat(201))]) {
                    expect(() => parseJeopardyBoard(invalid)).toThrow();
                }
            });
        });
    });

    it('rejects incomplete, ambiguous, empty, or oversized entries', () => {
        for (const invalid of ['', text.replace('\nFive? | Fifth', ''), `${text}\nSix | Sixth`,
            text.replace('One? | First', 'One? First'), text.replace('One? | First', ' | First'),
            text.replace('One? | First', 'One? | '), text.replace('One? | First', 'One? | First | Extra'),
            text.replace('Winter', 'x'.repeat(81)), text.replace('One?', 'x'.repeat(401)),
            text.replace('First', 'x'.repeat(201))]) {
            expect(() => parseJeopardyCategory(invalid)).toThrow();
        }
    });
});

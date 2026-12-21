import { describe, expect, it } from 'vitest';
import { parseJeopardyCategory } from './jeopardyImport';

const text = 'Winter\nOne? | First\nTwo? | Second\nThree? | Third\nFour? | Fourth\nFive? | Fifth';

describe('Jeopardy category import', () => {
    it('parses five question and answer pairs in order, allowing blank lines and CRLF', () => {
        expect(parseJeopardyCategory(`\n${text.replaceAll('\n', '\r\n')}\n`)).toEqual({
            name: 'Winter',
            clues: ['First', 'Second', 'Third', 'Fourth', 'Fifth'].map((answer, index) => ({
                question: ['One?', 'Two?', 'Three?', 'Four?', 'Five?'][index], answer
            }))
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

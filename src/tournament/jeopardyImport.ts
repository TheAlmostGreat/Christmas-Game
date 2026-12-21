export interface ImportedCategory {
    name: string;
    clues: { question: string; answer: string }[];
}

/** One category name followed by five question | answer lines, in ascending value order. */
export function parseJeopardyCategory(text: string): ImportedCategory {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length !== 6) throw new Error('Enter one category name followed by exactly five question | answer lines.');
    const name = lines[0]!;
    if (name.length > 80) throw new Error('Category names must be at most 80 characters.');
    const clues = lines.slice(1).map((line, index) => {
        const separator = line.indexOf('|');
        const question = line.slice(0, separator).trim();
        const answer = line.slice(separator + 1).trim();
        if (separator < 0 || !question || !answer || answer.includes('|')) {
            throw new Error(`Line ${index + 2} must contain one question | answer pair.`);
        }
        if (question.length > 400 || answer.length > 200) {
            throw new Error(`Line ${index + 2} exceeds the 400-character question or 200-character answer limit.`);
        }
        return { question, answer };
    });
    return { name, clues };
}

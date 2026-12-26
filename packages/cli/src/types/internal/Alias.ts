/** One of the `paths` of a tsconfig: what stands before and after its star, and the files that it stands for. Without a star, `end` is `null`. */
export type Alias = { start: string; end: string | null; targets: string[] };

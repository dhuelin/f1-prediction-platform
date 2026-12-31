/** "Andrea Kimi Antonelli" is Antonelli, "Nyck de Vries" is de Vries, "Carlos Sainz Jr." is Sainz Jr. */
export const surname = (name: string) => name.match(/(?:\s\p{Ll}+)*\s\S+(?:\sJr\.?)?$/u)?.[0].trim() ?? name

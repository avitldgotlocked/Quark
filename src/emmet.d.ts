declare module "emmet" {
  export default function expandAbbreviation(
    abbreviation: string,
    config?: { syntax?: string },
  ): string;
}

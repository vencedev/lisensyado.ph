/*
 * Illustrative only. Adapt to the repository's ESLint version/configuration.
 * Prefer dependency-cruiser for graph-wide cycle and boundary validation.
 */
module.exports = {
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: [
              "@/modules/*/infrastructure/**",
              "@/modules/*/persistence/**",
              "@/modules/*/entities/**",
              "@/modules/*/internal/**"
            ],
            message:
              "Import another module through its public interface, not its private implementation."
          }
        ]
      }
    ]
  }
};

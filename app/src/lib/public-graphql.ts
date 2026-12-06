import { buildSchema, execute, Kind, parse, validate, visit } from "graphql";
import { dashboard, range, uuid } from "./metrics";

const schema = buildSchema(`
  type Day { day: String!, views: Int, clones: Int, stars: Int! }
  type Totals { views: Float!, clones: Float!, stars: Int! }
  type Dashboard { names: [String!]!, start: String!, end: String!, daily: [Day!]!, current: Totals!, previous: Totals! }
  type Query { dashboard(id: ID!, start: String, end: String): Dashboard }
`);

export async function publicQuery(
  source: string,
  variables?: Record<string, unknown>,
) {
  try {
    const document = parse(source, { maxTokens: 256 });
    let cost = 0;
    let operations = 0;
    let blocked = false;
    visit(document, {
      OperationDefinition(node) {
        operations++;
        blocked ||= node.operation !== "query";
      },
      FragmentDefinition() {
        blocked = true;
      },
      Field(node) {
        blocked ||= node.name.value.startsWith("__");
        cost +=
          node.name.value === "dashboard"
            ? 25
            : node.name.value === "daily"
              ? 20
              : 1;
      },
    });
    if (
      operations !== 1 ||
      blocked ||
      cost > 65 ||
      document.definitions[0]?.kind !== Kind.OPERATION_DEFINITION
    ) {
      return { errors: [{ message: "Query exceeds the public query limits" }] };
    }
    const errors = validate(schema, document);
    if (errors.length) return { errors };
    const result = await execute({
      schema,
      document,
      variableValues: variables,
      rootValue: {
        async dashboard(args: { id: string; start?: string; end?: string }) {
          const id = uuid.safeParse(args.id);
          if (!id.success) return null;
          const params = new URLSearchParams();
          if (args.start) params.set("start", args.start);
          if (args.end) params.set("end", args.end);
          try {
            return await dashboard({ publicId: id.data }, range(params));
          } catch (error) {
            if (
              error instanceof RangeError ||
              (error instanceof Error && error.name === "ZodError")
            )
              throw new Error("Invalid date range");
            console.error("Public dashboard query failed");
            throw new Error("Dashboard unavailable");
          }
        },
      },
    });
    return result;
  } catch {
    return { errors: [{ message: "Invalid GraphQL query" }] };
  }
}

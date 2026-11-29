/**
 * @author: srinivasaimandi
 */

const { gql, UserInputError, ForbiddenError } = require("apollo-server-express");
const { getData, saveData, resetData } = require("./utils/dataUtils");
const {
  PROTECTED_USER_IDS,
  validateNewUser,
  validateUserUpdate,
  pickUserUpdates,
  nextUserId,
} = require("./utils/userValidation");

const User = require("./models/User");
const { READ_ONLY_MESSAGE } = require("./middleware/auth");
const { parseQuery, queryUsers } = require("./public/scripts/userQuery");

// Profile fields are optional; see GET /api/options for the allowed values.
// In updateUser, null clears role, country, dateOfBirth and avatar.
const PROFILE_ARGS = `
    role: String
    country: String
    status: String
    skills: [String!]
    dateOfBirth: String
    experience: Int
    bio: String
    avatar: String
    access: String
    twoFactor: Boolean
`;

const typeDefs = gql`
  # Passwords can be set (createUser, updateUser) but are never returned
  type User {
    id: Int!
    name: String!
    email: String!
    username: String!
    role: String
    "ISO 3166-1 alpha-2 code, e.g. IN"
    country: String
    status: String!
    skills: [String!]!
    "YYYY-MM-DD"
    dateOfBirth: String
    "Years of experience, 0 to 40"
    experience: Int!
    bio: String!
    "Image as a base64 data URL"
    avatar: String
    "admin (can change users) or viewer (can only read)"
    access: String!
    "Signing in needs a code sent to the user's email"
    twoFactor: Boolean!
  }

  type Query {
    """
    Same filters, sort and paging as GET /api/users,
    e.g. users(role: "developer", sort: "-experience", page: 1, limit: 5)
    """
    users(q: String, role: String, status: String, country: String, sort: String, page: Int, limit: Int): [User!]!
    user(id: Int!): User
    searchUsers(name: String, email: String): [User!]!
    userCount: Int!
  }

  type Mutation {
    createUser(
      name: String!
      email: String!
      username: String!
      password: String!
      ${PROFILE_ARGS}
    ): User!
    bulkAddUsers(users: [NewUserInput!]!): [User!]!
    updateUser(
      id: Int!
      name: String
      email: String
      username: String
      password: String
      ${PROFILE_ARGS}
    ): User
    deleteUser(id: Int!): Boolean!
    "Deletes all of them or none: a protected or missing id is an error. Returns the deleted ids."
    deleteUsers(ids: [Int!]!): [Int!]!
    resetData: Boolean!
  }

  input NewUserInput {
    name: String!
    email: String!
    username: String!
    password: String!
    ${PROFILE_ARGS}
  }
`;

// Viewers may run queries but no mutations (same rule as the REST API)
function writable(resolve) {
  return (parent, args, context, info) => {
    if (!context.canWrite) {
      throw new ForbiddenError(READ_ONLY_MESSAGE);
    }
    return resolve(parent, args, context, info);
  };
}

const resolvers = {
  Query: {
    users: (_, args, { workspace }) => {
      // Same rules as the REST query string, so numbers are passed as text
      const params = {};
      for (const [key, value] of Object.entries(args)) {
        if (value !== null && value !== undefined) params[key] = String(value);
      }
      const { query, error } = parseQuery(params);
      if (error) {
        throw new UserInputError(error.message, { field: error.field });
      }
      return queryUsers(getData(workspace).users, query).users;
    },
    user: (_, { id }, { workspace }) => {
      const data = getData(workspace);
      return data.users.find((u) => u.id === id);
    },
    searchUsers: (_, { name, email }, { workspace }) => {
      const data = getData(workspace);
      let results = data.users;
      if (name) {
        results = results.filter((u) =>
          u.name.toLowerCase().includes(name.toLowerCase())
        );
      }
      if (email) {
        results = results.filter((u) =>
          u.email.toLowerCase().includes(email.toLowerCase())
        );
      }
      return results;
    },
    userCount: (_, __, { workspace }) => {
      const data = getData(workspace);
      return data.users.length;
    },
  },
  Mutation: {
    createUser: writable((_, args, { workspace }) => {
      const data = getData(workspace);
      const newUser = new User({ ...pickUserUpdates(args), id: nextUserId(data) });
      const error = validateNewUser(data.users, newUser);
      if (error) {
        throw new UserInputError(error.message, { field: error.field });
      }
      data.users.push(newUser);
      saveData(workspace, data);
      return newUser;
    }),
    bulkAddUsers: writable((_, { users: newUsers }, { workspace }) => {
      const data = getData(workspace);
      const addedUsers = [];
      newUsers.forEach((userData) => {
        const newUser = new User({ ...pickUserUpdates(userData), id: nextUserId(data) });
        // Invalid users and duplicates are skipped; the rest are added.
        if (validateNewUser(data.users, newUser)) {
          return;
        }
        data.users.push(newUser);
        addedUsers.push(newUser);
      });
      saveData(workspace, data);
      return addedUsers;
    }),
    updateUser: writable((_, { id, ...args }, { workspace }) => {
      if (PROTECTED_USER_IDS.includes(id)) {
        throw new ForbiddenError(`User with id ${id} is restricted from editing`);
      }
      const data = getData(workspace);
      const userIndex = data.users.findIndex((u) => u.id === id);
      if (userIndex === -1) return null;
      const updates = pickUserUpdates(args);
      const error = validateUserUpdate(data.users, id, updates);
      if (error) {
        throw new UserInputError(error.message, { field: error.field });
      }
      data.users[userIndex] = { ...data.users[userIndex], ...updates };
      saveData(workspace, data);
      return data.users[userIndex];
    }),
    deleteUser: writable((_, { id }, { workspace }) => {
      const data = getData(workspace);
      const userIndex = data.users.findIndex((u) => u.id === id);
      if (PROTECTED_USER_IDS.includes(id)) return false;
      else if (userIndex === -1) return false;
      else {
        data.users.splice(userIndex, 1);
        saveData(workspace, data);
        return true;
      }
    }),
    deleteUsers: writable((_, { ids }, { workspace }) => {
      const uniqueIds = [...new Set(ids)];
      if (uniqueIds.length === 0) {
        throw new UserInputError("ids must not be empty", { field: "ids" });
      }
      const protectedIds = uniqueIds.filter((id) => PROTECTED_USER_IDS.includes(id));
      if (protectedIds.length) {
        throw new ForbiddenError(`User with id ${protectedIds.join(", ")} is restricted from deleting`);
      }
      const data = getData(workspace);
      const missingIds = uniqueIds.filter((id) => !data.users.some((u) => u.id === id));
      if (missingIds.length) {
        throw new UserInputError(`Users not found: ${missingIds.join(", ")}`, { field: "ids" });
      }
      data.users = data.users.filter((u) => !uniqueIds.includes(u.id));
      saveData(workspace, data);
      return uniqueIds;
    }),
    resetData: writable((_, __, { workspace }) => {
      try {
        resetData(workspace);
        return true;
      } catch (error) {
        return false;
      }
    }),
  },
};

module.exports = { typeDefs, resolvers };

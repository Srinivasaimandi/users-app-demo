/**
 * @author: srinivasaimandi
 */

const { PROFILE_DEFAULTS } = require("../public/scripts/userOptions");

class User {
    // Profile fields that aren't given get their defaults (status "active", no skills...)
    constructor({ id, name, email, username, password, ...profile }) {
        this.id = id;
        this.name = name;
        this.email = email;
        this.username = username;
        this.password = password;
        for (const [field, fallback] of Object.entries(PROFILE_DEFAULTS)) {
            this[field] = profile[field] !== undefined ? profile[field] : structuredClone(fallback);
        }
    }

    // What API responses show: everything except the password
    static toPublic(user) {
        const { password, ...publicFields } = user;
        return publicFields;
    }
}

module.exports = User;


/**
 * Shared test environment setup.
 *
 * Provides predictable environment settings for the
 * Munisible Task Force automated test suite.
 */

process.env.NODE_ENV = "test";
process.env.TZ = "UTC";

/**
 * Prevent tests from depending on production credentials.
 */
delete process.env.DATABASE_URL;
delete process.env.JWT_SECRET;
delete process.env.PRIVATE_KEY;
delete process.env.BLOCKCHAIN_RPC_URL;

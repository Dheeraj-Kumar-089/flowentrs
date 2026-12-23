import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from './handler.mjs'

const env = {
  INSTANCE_ID: 'i-0123456789abcdef0',
  SITE_ORIGIN: 'https://www.projectrs.me'
}

const event = (method, path) => ({
  headers: { origin: env.SITE_ORIGIN },
  requestContext: { http: { method } },
  rawPath: path
})

test('unexpected origin never calls EC2', async () => {
  const ec2 = { send: () => { throw new Error('should not be called') } }
  const response = await createHandler(ec2, env)({ ...event('POST', '/start'), headers: { origin: 'https://example.invalid' } })
  assert.equal(response.statusCode, 403)
})

test('start without an access code starts only a stopped instance', async () => {
  const calls = []
  const ec2 = {
    send: async command => {
      calls.push(command.constructor.name)
      return calls.length === 1
        ? { Reservations: [{ Instances: [{ State: { Name: 'stopped' } }] }] }
        : {}
    }
  }
  const response = await createHandler(ec2, env)(event('POST', '/start'))
  assert.equal(response.statusCode, 202)
  assert.deepEqual(calls, ['DescribeInstancesCommand', 'StartInstancesCommand'])
})

test('start on a running instance does not start it again', async () => {
  const calls = []
  const ec2 = {
    send: async command => {
      calls.push(command.constructor.name)
      return { Reservations: [{ Instances: [{ State: { Name: 'running' } }] }] }
    }
  }
  const response = await createHandler(ec2, env)(event('POST', '/start'))
  assert.equal(response.statusCode, 200)
  assert.deepEqual(calls, ['DescribeInstancesCommand'])
})

test('status reads instance state without starting it', async () => {
  const calls = []
  const ec2 = {
    send: async command => {
      calls.push(command.constructor.name)
      return { Reservations: [{ Instances: [{ State: { Name: 'running' } }] }] }
    }
  }
  const response = await createHandler(ec2, env)(event('GET', '/status'))
  assert.deepEqual(JSON.parse(response.body), { state: 'running' })
  assert.deepEqual(calls, ['DescribeInstancesCommand'])
})

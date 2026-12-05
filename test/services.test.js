import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import '@thzero/library_common/utility/string.js';
import LibraryCommonServiceConstants from '../constants.js';
import ConfigService from '../service/config.js';
import LoggerService from '../service/logger.js';
import BaseValidationService from '../service/validation.js';
import BaseMonitoringService from '../service/monitoring.js';
import NotImplementedError from '@thzero/library_common/errors/notImplemented.js';

const inject = (target, name, value) => {
	Object.defineProperty(target, name, { value, writable: true, configurable: true });
	return target;
};

describe('ConfigService', () => {
	// It wraps a config provider - node-config in practice - which throws on an
	// unknown key rather than returning undefined. That throw is what the default
	// is for.
	const provider = (values) => ({
		get(key) {
			if (!(key in values))
				throw new Error(`Configuration property "${key}" is not defined`);
			return values[key];
		}
	});

	it('reads a key from the provider', () => {
		const service = new ConfigService(provider({ 'app.port': 3000 }));
		assert.equal(service.get('app.port'), 3000);
	});

	it('returns the default when the key is unknown', () => {
		const service = new ConfigService(provider({}));
		assert.equal(service.get('app.missing', 'fallback'), 'fallback');
		assert.equal(service.get('app.missing', null), null);
	});

	// The default is only used when one was actually supplied. Passing no default
	// lets the provider's throw escape, so a genuinely required key fails loudly
	// at boot rather than becoming undefined somewhere later.
	it('rethrows when no default is supplied', () => {
		const service = new ConfigService(provider({}));
		assert.throws(() => service.get('app.missing'), /is not defined/);
	});

	it('an explicit undefined default is the same as none', () => {
		const service = new ConfigService(provider({}));
		assert.throws(() => service.get('app.missing', undefined), /is not defined/);
	});

	it('a falsy configured value is returned, not replaced by the default', () => {
		const service = new ConfigService(provider({ 'app.enabled': false, 'app.count': 0 }));
		assert.equal(service.get('app.enabled', true), false);
		assert.equal(service.get('app.count', 99), 0);
	});

	// node-config also has has(). Building an Error to find out a key is absent
	// costs a stack trace, and optional keys are read on request paths.
	describe('with a provider that can answer has()', () => {
		const askable = (values) => {
			const base = provider(values);
			const calls = { get: 0, has: 0 };
			return {
				calls,
				has(key) { calls.has++; return key in values; },
				get(key) { calls.get++; return base.get(key); }
			};
		};

		it('returns the default for a missing key without calling get', () => {
			const config = askable({});
			const service = new ConfigService(config);
			assert.equal(service.get('app.missing', 'fallback'), 'fallback');
			assert.equal(config.calls.has, 1);
			assert.equal(config.calls.get, 0);
		});

		it('reads a present key, falsy values included', () => {
			const config = askable({ 'app.count': 0, 'app.enabled': false });
			const service = new ConfigService(config);
			assert.equal(service.get('app.count', 99), 0);
			assert.equal(service.get('app.enabled', true), false);
		});

		it('does not consult has() when no default was supplied, so a required key still fails loudly', () => {
			const config = askable({});
			const service = new ConfigService(config);
			assert.throws(() => service.get('app.missing'), /is not defined/);
			assert.equal(config.calls.has, 0);
		});
	});
});

describe('LoggerService', () => {
	// A fan-out logger: it holds keys, resolves them during init, and forwards
	// every call to all of them.
	const newLogger = (name, calls) => ({
		async initLogger(logLevel, prettify, configLogging) { calls.push({ name, init: { logLevel, prettify, configLogging } }); },
		debug(...args) { calls.push({ name, level: 'debug', args }); },
		debug2(...args) { calls.push({ name, level: 'debug2', args }); },
		error(...args) { calls.push({ name, level: 'error', args }); },
		info2(...args) { calls.push({ name, level: 'info2', args }); }
	});

	const newInjector = (services) => ({ getService: (key) => services[key] });

	let service;
	let calls;

	beforeEach(() => {
		service = new LoggerService();
		calls = [];
	});

	it('registers a key once, however many times it is offered', () => {
		service.register('a');
		service.register('a');
		service.register('b');
		assert.deepEqual(service._loggerKeys, [ 'a', 'b' ]);
	});

	it('resolves each registered key during init and initialises it', async () => {
		service.register('a');
		service.register('b');
		const services = {
			a: newLogger('a', calls),
			b: newLogger('b', calls),
			[LibraryCommonServiceConstants.InjectorKeys.SERVICE_CONFIG]: {
				get: () => ({ level: 'debug', prettify: false })
			}
		};
		inject(service, '_injector', newInjector(services));
		inject(service, '_config', services[LibraryCommonServiceConstants.InjectorKeys.SERVICE_CONFIG]);

		await service.init(newInjector(services));

		const inits = calls.filter(c => c.init);
		assert.deepEqual(inits.map(c => c.name), [ 'a', 'b' ]);
		assert.equal(inits[0].init.logLevel, 'debug');
	});

	it('forwards a call to every logger', () => {
		service._loggers = [ newLogger('a', calls), newLogger('b', calls) ];
		service.debug('C', 'm', 'msg', null, 'cid');
		assert.deepEqual(calls.map(c => c.name), [ 'a', 'b' ]);
		assert.deepEqual(calls[0].args, [ 'C', 'm', 'msg', null, 'cid', undefined ]);
	});

	// A broken logger must not take down the application, and must not stop the
	// others from getting the line.
	it('a throwing logger does not stop the rest', () => {
		service._loggers = [
			{ debug() { throw new Error('boom'); } },
			newLogger('good', calls)
		];
		assert.doesNotThrow(() => service.debug('C', 'm', 'msg', null, 'cid'));
		assert.equal(calls.length, 1);
		assert.equal(calls[0].name, 'good');
	});

	it('logs nothing and throws nothing when no logger is registered', () => {
		service._loggers = [];
		assert.doesNotThrow(() => service.debug('C', 'm', 'msg', null, 'cid'));
		assert.doesNotThrow(() => service.error('C', 'm', 'msg', null, 'cid'));
	});

	// The facade used to fan every call out to every backend, inside a try/catch,
	// and only then did each backend compare the level. The auth middlewares make
	// around ten debug calls per request, all of which are off in production.
	describe('level gate', () => {
		it('resolves the configured level during init', async () => {
			service.register('a');
			const services = {
				a: newLogger('a', calls),
				[LibraryCommonServiceConstants.InjectorKeys.SERVICE_CONFIG]: {
					get: () => ({ level: 'info', prettify: false })
				}
			};
			inject(service, '_injector', newInjector(services));
			inject(service, '_config', services[LibraryCommonServiceConstants.InjectorKeys.SERVICE_CONFIG]);

			await service.init(newInjector(services));

			assert.equal(service._level, LoggerService.Levels.info);
			assert.equal(service.isDebugEnabled(), false);
			assert.equal(service.isTraceEnabled(), false);
			assert.equal(service.isLevelEnabled('info'), true);
			assert.equal(service.isLevelEnabled('warn'), true);
		});

		it('drops a call below the level before it reaches any logger', () => {
			service._loggers = [ newLogger('a', calls) ];
			service._level = LoggerService.Levels.info;

			service.debug('C', 'm', 'msg', null, 'cid');
			service.debug2('msg', null, 'cid');
			assert.equal(calls.length, 0);

			service.info2('msg', null, 'cid');
			service.error('C', 'm', 'msg', null, 'cid');
			assert.deepEqual(calls.map(c => c.level), [ 'info2', 'error' ]);
		});

		it('forwards everything until init has resolved a level', () => {
			service._loggers = [ newLogger('a', calls) ];
			service.debug('C', 'm', 'msg', null, 'cid');
			assert.equal(calls.length, 1);
			assert.equal(service.isDebugEnabled(), true);
		});

		it('resolves level names case-insensitively and treats unknown ones as everything on', () => {
			assert.equal(LoggerService.resolveLevel('DEBUG'), LoggerService.Levels.debug);
			assert.equal(LoggerService.resolveLevel(' trace '), LoggerService.Levels.trace);
			assert.equal(LoggerService.resolveLevel('off'), LoggerService.Levels.off);
			assert.equal(LoggerService.resolveLevel('nonsense'), Number.MAX_VALUE);
			assert.equal(LoggerService.resolveLevel(null), Number.MAX_VALUE);
		});

		it('does not treat Object.prototype members as level names', () => {
			for (const name of [ 'constructor', 'toString', '__proto__', 'hasOwnProperty' ]) {
				assert.equal(LoggerService.resolveLevel(name), Number.MAX_VALUE, name);
				service._level = LoggerService.Levels.off;
				assert.equal(service.isLevelEnabled(name), true, name);
			}
		});

		it('off silences every level', () => {
			service._loggers = [ newLogger('a', calls) ];
			service._level = LoggerService.Levels.off;
			service.error('C', 'm', 'msg', null, 'cid');
			service.debug('C', 'm', 'msg', null, 'cid');
			assert.equal(calls.length, 0);
		});
	});
});

describe('BaseValidationService', () => {
	it('throws NotImplementedError on the base rather than accepting everything', () => {
		const service = new BaseValidationService();
		for (const value of [ null, undefined, {}, 'anything' ])
			assert.throws(() => service.check('cid', null, value), NotImplementedError);
	});
});

describe('BaseMonitoringService', () => {
	it('declares the whole metrics surface', () => {
		const service = new BaseMonitoringService();
		for (const member of [ 'check', 'increment', 'decrement', 'gauge', 'histogram',
			'distribution', 'set', 'unique', 'event' ])
			assert.equal(typeof service[member], 'function', member);
	});

	it('does nothing and throws nothing, being the abstract base', () => {
		const service = new BaseMonitoringService();
		inject(service, '_logger', { debug() {}, error() {}, exception() {} });
		for (const member of [ 'increment', 'decrement', 'gauge', 'histogram', 'distribution', 'set', 'unique' ])
			assert.doesNotThrow(() => service[member]('cid', 'metric', 1), member);
	});

	it('passes the correlationId, stat name and value to gauge', () => {
		const service = new BaseMonitoringService();
		const calls = [];
		service.gauge = (...args) => calls.push(args);
		service._handleCpu('cid', 1, 2);
		service._handleEventLoop('cid', 3, 4, 5);
		service._handleGC('cid', 6, 7, 8);
		service._handleMemory('cid', 9, 10, 11, 12, 13);
		assert.deepEqual(calls, [
			[ 'cid', 'cpu.process', 1 ],
			[ 'cid', 'cpu.system', 2 ],
			[ 'cid', 'eventloop.latency.min', 3 ],
			[ 'cid', 'eventloop.latency.max', 4 ],
			[ 'cid', 'eventloop.latency.avg', 5 ],
			[ 'cid', 'gc.size', 6 ],
			[ 'cid', 'gc.used', 7 ],
			[ 'cid', 'gc.duration', 8 ],
			[ 'cid', 'memory.process.private', 9 ],
			[ 'cid', 'memory.process.physical', 10 ],
			[ 'cid', 'memory.process.virtual', 11 ],
			[ 'cid', 'memory.system.used', 12 ],
			[ 'cid', 'memory.system.total', 13 ]
		]);
	});

	it('waits for the base init and surfaces its failure', async () => {
		const service = new BaseMonitoringService();
		let initialized = false;
		service._initialize = () => { initialized = true; };
		const injector = { getService() { throw new Error('injector failed'); } };
		await assert.rejects(service.init(injector), /injector failed/);
		assert.equal(initialized, false);
	});
});

describe('constants', () => {
	// These four are separate from library_server's keys - they are what every
	// Service and Repository resolves for itself during init, on either side.
	it('declares the four injector keys the Service base resolves', () => {
		assert.deepEqual(LibraryCommonServiceConstants.InjectorKeys, {
			SERVICE_CONFIG: 'serviceConfig',
			SERVICE_LOGGER: 'serviceLogger',
			SERVICE_MONITORING: 'serviceMonitoring',
			SERVICE_VALIDATION: 'serviceValidation'
		});
	});
});

describe('LoggerService.flush', () => {
	it('flushes every backend that can and skips the rest', async () => {
		const service = new LoggerService();
		const flushed = [];
		service._loggers = [
			{ flush: async () => { flushed.push('a'); } },
			{},
			{ flush: () => { throw new Error('sync'); } },
			{ flush: async () => { throw new Error('async'); } },
			{ flush: async () => { flushed.push('b'); } }
		];
		await service.flush();
		assert.deepEqual(flushed, [ 'a', 'b' ]);
	});
});

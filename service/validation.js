import NotImplementedError from '@thzero/library_common/errors/notImplemented.js';

import Service from './index.js';

class BaseValidationService extends Service {
	check(correlationId, schema, value, context, prefix) {
		throw new NotImplementedError();
	}
}

export default BaseValidationService;

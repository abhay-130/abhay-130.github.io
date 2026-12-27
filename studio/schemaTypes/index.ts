import { postType } from './post';
import socialPost from './socialPost';
import project from './project'; // <--- Make sure this import line is active!
import { serviceType } from './service';

export const schemaTypes = [
  project,
  postType,
  socialPost,
  serviceType,
];
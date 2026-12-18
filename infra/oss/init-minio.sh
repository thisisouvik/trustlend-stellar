#!/bin/sh
set -eu

mc alias set trustlend http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD"
mc mb --ignore-existing "trustlend/$S3_BUCKET"

cat > /tmp/trustlend-kyc-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:ListBucket", "s3:GetBucketLocation"], "Resource": ["arn:aws:s3:::$S3_BUCKET"] },
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject"], "Resource": ["arn:aws:s3:::$S3_BUCKET/kyc/*"] }
  ]
}
EOF

mc admin user add trustlend "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY"
mc admin policy create trustlend trustlend-kyc /tmp/trustlend-kyc-policy.json
if ! output=$(mc admin policy attach trustlend trustlend-kyc --user "$S3_ACCESS_KEY_ID" 2>&1); then
  if ! printf '%s\n' "$output" | grep -Eqi 'already in effect|no net effect'; then
    printf '%s\n' "$output" >&2
    exit 1
  fi
fi
mc alias set --api S3v4 --path on app http://minio:9000 "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY"
mc ls "app/$S3_BUCKET" >/dev/null
